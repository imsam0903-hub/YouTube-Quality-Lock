(() => {
  if(window.__YTQualityLockEngine){window.__YTQualityLockEngine.tick();return;}
  const C=window.__YTQualityLockCore, channel='YT_QUALITY_LOCK_V1';
  let settings=null,player=null,video=null,key='',target='',lastAttempt=-Infinity,touched=false,autoApplied=false;
  let manual=false,cap=null,recoveryAuto=false,recoveryReason='',recoverAt=-Infinity,waits=[],waitingAt=0;
  let fps=0,fpsSample=null,attached=null,adWas=false,lastStatus='',lastPublished=0,lastSeek=-Infinity;
  function publish(s){const now=Date.now(),json=JSON.stringify(s);if(json===lastStatus&&now-lastPublished<5000)return;lastStatus=json;lastPublished=now;window.postMessage({channel,type:'status',data:s},location.origin);}
  function findPlayer(){
    const active=document.querySelector('ytd-reel-video-renderer[is-active] #movie_player');if(active)return active;
    const ps=[...document.querySelectorAll('#movie_player, #player, .html5-video-player')];
    return ps.find(p=>typeof p.getAvailableQualityLevels==='function'&&p.getBoundingClientRect().width>0)||ps.find(p=>p.querySelector('video')&&p.getBoundingClientRect().width>0)||null;
  }
  function read(fn,fallback){try{return fn()??fallback;}catch{return fallback;}}
  function reset(){target='';lastAttempt=-Infinity;autoApplied=false;manual=false;cap=null;recoveryAuto=false;recoveryReason='';recoverAt=-Infinity;waits=[];waitingAt=0;fps=0;fpsSample=null;lastSeek=-Infinity;}
  function inAd(){return !!player&&(player.classList.contains('ad-showing')||player.classList.contains('ad-interrupting'));}
  function recover(fatal=false){
    if(!settings?.enabled||settings.recovery==='off'||manual||recoveryAuto||inAd()||Date.now()-recoverAt<20000)return;
    if(C.profile(settings,location.pathname.startsWith('/shorts/'),fps).quality==='auto')return;
    const levels=read(()=>player.getAvailableQualityLevels(),[]),current=read(()=>player.getPlaybackQuality(),'');
    const base=cap||target.split(':')[0]||current;
    const next=!fatal&&settings.recovery==='lower'?C.lower(levels,base):null;
    if(next){cap=next;recoveryReason='반복 버퍼링으로 '+C.label(next)+'까지 낮췄습니다. 다음 영상에서 원래 설정으로 돌아갑니다.';}
    else {recoveryAuto=true;recoveryReason=fatal?'재생 오류가 감지되어 화질 고정을 해제했습니다. 오류가 계속되면 페이지를 새로고침해 주세요.':'버퍼링이 계속되어 이 영상은 유튜브 자동 화질로 전환합니다.';}
    recoverAt=Date.now();waits=[];waitingAt=0;target='';autoApplied=false;tick();
  }
  const handlers={
    waiting:()=>{if(!video||video.paused||video.seeking||video.currentTime<1||inAd()||Date.now()-lastSeek<3000)return;
      const now=Date.now();if(!waitingAt)waitingAt=now;waits=waits.filter(t=>now-t<45000);if(!waits.length||now-waits.at(-1)>=1500)waits.push(now);if(waits.length>=3)recover();},
    playing:()=>{waitingAt=0;},
    pause:()=>{waitingAt=0;fpsSample=null;},
    seeking:()=>{lastSeek=Date.now();waitingAt=0;waits=[];fpsSample=null;},
    error:()=>{if(video?.error)recover(true);}
  };
  function attach(v){if(v===attached)return;
    if(attached?.removeEventListener)for(const [n,fn]of Object.entries(handlers))attached.removeEventListener(n,fn);
    attached=v;waitingAt=0;waits=[];fpsSample=null;
    if(v?.addEventListener)for(const[n,fn]of Object.entries(handlers))v.addEventListener(n,fn);
  }
  function detectFps(data){
    fps=Math.max(fps,C.fpsValue(data));
    const n=Number(read(()=>player.getVideoData().fps,0));if(n>=10&&n<=240)fps=Math.max(fps,n);
    if(fps||!video||video.paused||video.seeking)return;
    const frames=Number(read(()=>video.getVideoPlaybackQuality().totalVideoFrames,0)),media=video.currentTime;
    if(!frames||!Number.isFinite(media))return;
    if(fpsSample){const dt=media-fpsSample.media,df=frames-fpsSample.frames;if(dt>=1&&dt<=5&&df>0){const rate=df/dt;if(rate>=10&&rate<=240)fps=Math.round(rate);}}
    if(!fpsSample||media-fpsSample.media>=1||media<fpsSample.media)fpsSample={frames,media};
  }
  function tick(){
    if(!settings)return;const p=findPlayer();if(!p){attach(null);player=null;publish({state:'waiting',reason:'영상을 열면 자동 적용됩니다.'});return;}
    const id=read(()=>p.getVideoData().video_id,'')||location.pathname+location.search;
    const changedPlayer=p!==player;player=p;
    if(id!==key){key=id;reset();}else if(changedPlayer){target='';lastAttempt=-Infinity;autoApplied=false;}
    video=p.querySelector('video');attach(video);
    if(inAd()){adWas=true;target='';lastAttempt=-Infinity;autoApplied=false;waits=[];waitingAt=0;publish({state:'ad',reason:'광고 종료 후 본영상에 다시 적용합니다.'});return;}
    if(adWas){adWas=false;fps=0;fpsSample=null;waits=[];waitingAt=0;}
    let levels=read(()=>p.getAvailableQualityLevels(),[]);if(!Array.isArray(levels))levels=[];
    const current=read(()=>p.getPlaybackQuality(),''),currentLabel=String(read(()=>p.getPlaybackQualityLabel(),''));
    const data=read(()=>p.getAvailableQualityData(),[]);detectFps(data);
    const choice=C.profile(settings,location.pathname.startsWith('/shorts/'),fps);
    const common={current,currentLabel,width:video?.videoWidth||0,height:video?.videoHeight||0,fps,profile:choice.profile,levels:levels.filter(q=>Object.hasOwn(C.heights,q))};
    if(manual&&settings.respectManual&&settings.enabled){publish({...common,state:'manual',target:current,premium:C.isPremium(currentLabel)?'confirmed':'off',reason:'수동으로 선택한 화질을 유지합니다. 다음 영상 또는 저장 버튼을 누르면 자동 설정을 다시 적용합니다.'});return;}
    if(video?.error&&settings.enabled&&choice.quality!=='auto'&&settings.recovery!=='off'&&!recoveryAuto){recover(true);return;}
    if(waitingAt&&Date.now()-waitingAt>=12000&&!video?.paused&&!video?.seeking){recover();}
    const auto=!settings.enabled||choice.quality==='auto'||recoveryAuto;
    if(auto){
      if(!autoApplied&&(settings.enabled||touched)){
        try{if(typeof p.setPlaybackQualityRange!=='function')throw Error();p.setPlaybackQualityRange('auto','auto');p.setPlaybackQuality?.('auto');autoApplied=true;touched=false;}
        catch{publish({...common,state:'unsupported',reason:'플레이어의 화질 제어 기능을 사용할 수 없습니다.'});return;}
      }
      publish({...common,state:!settings.enabled?'off':recoveryAuto?'recovery':'auto',target:'auto',premium:'off',reason:recoveryReason});return;
    }
    let selected=C.choose(levels,choice.quality);
    if(cap&&selected&&C.heights[selected]>C.heights[cap])selected=C.choose(levels,cap);
    if(!selected){publish({...common,state:'waiting',reason:'제공 화질 목록을 기다리는 중입니다.'});return;}
    const chosen=C.variant(data,selected,settings.preferPremium&&!cap);
    const wantsPremium=!!(chosen&&(C.isPremium(chosen.qualityLabel)||chosen.paygatedQualityDetails));
    const confirmed=C.isPremium(currentLabel)&&current===selected;
    const selectionKey=selected+':'+(chosen?.formatId!=null?JSON.stringify(chosen.formatId):'default');
    const matched=current===selected&&(!wantsPremium||confirmed),now=Date.now();
    const due=selectionKey!==target||(settings.enforce&&now-lastAttempt>=(matched?30000:8000));let error=false;
    if(due&&now-lastAttempt>=1000){target=selectionKey;lastAttempt=now;
      try{if(typeof p.setPlaybackQualityRange!=='function')throw Error();
        if(chosen?.formatId!=null)p.setPlaybackQualityRange(selected,selected,chosen.formatId);
        else{p.setPlaybackQualityRange(selected,selected);p.setPlaybackQuality?.(selected);}touched=true;
      }catch{error=true;target='';}
    }
    publish({...common,state:error?'unsupported':cap?'recovery':matched?'matched':'applying',target:selected,
      premium:!settings.preferPremium||cap?'off':wantsPremium?(confirmed?'confirmed':'requested'):'unavailable',
      reason:error?'화질 제어 요청에 실패했습니다. 새로고침 후 다시 확인해 주세요.':recoveryReason|| (wantsPremium&&!confirmed?'Premium 화질을 요청했습니다. 실제 적용 여부를 확인 중입니다.':'')});
  }
  function onQualityClick(e){
    if(!e.isTrusted||!settings?.enabled||!settings.respectManual||!player||inAd())return;
    const row=e.target?.closest?.('.ytp-menuitem');if(!row||!player.contains?.(row))return;
    const label=String(row.querySelector?.('.ytp-menuitem-label')?.textContent||row.textContent||'').trim();
    const menu=row.closest?.('.ytp-quality-menu');
    const siblings=row.parentElement?.querySelectorAll?.('.ytp-menuitem-label')||[];
    const qualityList=!!menu||[...siblings].filter(x=>/^\d{3,4}p/.test(x.textContent?.trim()||'')).length>=2;
    if(qualityList&&(/^(\d{3,4}p|auto(?:matic)?\b|자동)/i.test(label))){manual=true;waits=[];waitingAt=0;}
  }
  document.addEventListener('click',onQualityClick,true);
  document.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' ')onQualityClick(e);},true);
  window.addEventListener('message',e=>{
    if(e.source!==window||e.origin!==location.origin||e.data?.channel!==channel||e.data.type!=='settings')return;
    const next=C.normalize(e.data.data);
    if(e.data.force===true||JSON.stringify(next)!==JSON.stringify(settings)){reset();}
    settings=next;tick();
  });
  for(const name of ['yt-navigate-finish','ytm-navigate-finish','yt-page-data-updated','yt-player-updated','loadedmetadata','playing','fullscreenchange','visibilitychange'])document.addEventListener(name,tick,true);
  window.addEventListener('pageshow',tick);window.addEventListener('popstate',tick);
  setInterval(()=>{if(document.visibilityState!=='hidden')tick();},2000);
  window.__YTQualityLockEngine={tick};window.postMessage({channel,type:'ready'},location.origin);
})();
