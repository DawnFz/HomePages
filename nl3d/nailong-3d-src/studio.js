/** Wire the miniature studio to one animation clock and an independent orbit camera. */
function openStudio() {
  const id=name=>document.getElementById(name),stage=id('stage'),canvas=id('model'),shadow=id('floor-shadow');
  const render=createRenderer(canvas),k=createKit(),root=k.group(),model=k.group(root);
  const J={rear:[-.99,.52,0],front:[1.07,.52,0],wheelRadius:.52,hub:[-.04,.56,0],throw:.20,pedalZ:.30,seat:[-.47,1.38,0],grip:[.62,1.56,.30],gear:1.8};
  const cycle=buildBicycle(k,model,J),rider=buildRider(k,model,J),coast=buildCoast(k,root,J);
  const rad=Math.PI/180,tau=2*Math.PI,rpmBase=36,motion=matchMedia('(prefers-reduced-motion: reduce)');
  const views={studio:{yaw:26,pitch:14},front:{yaw:90,pitch:5.8},side:{yaw:0,pitch:5.8},back:{yaw:-90,pitch:5.8}};
  const notes={studio:['斜前观察','腹斑贴着前腹的曲面，并不是一颗独立的白色球体。'],front:['正面观察','两只绿眼分列小脸两侧。宽肚、窄肩和短脚构成梨形轮廓。'],side:['侧面观察','小嘴略向前探，肚皮比胸口更圆。踝关节跟着踏板走，膝盖向前弯。'],back:['背面观察','从后脑到腰背是一条完整的黄色曲面，没有角、背刺或外凸的尾巴。']};
  const viewButtons=[...document.querySelectorAll('[data-view]')],rateButtons=[...document.querySelectorAll('[data-rate]')];
  const zoomSlider=id('zoom'),bearing=id('bearing'),needle=id('needle'),status=id('message');
  let yaw=views.studio.yaw*rad,pitch=views.studio.pitch*rad,zoom=1,chosen='studio',orbit=false,flight=null;
  let playing=!motion.matches,rate=1,time=0,last=null,lastPaint=-Infinity,handle=0,dirty=true,poseDirty=true;
  let cssWidth=1,cssHeight=1,aspect=1,bearingText='',noteKey='';
  const pointers=new Map(),phaseOf=t=>Math.PI/6+t*rpmBase*tau/60;

  const voice=id('laugh-audio'),sound=id('sound-toggle'),warning=id('sound-warning');
  const laugh=createLaughTrack(voice,laughCues,failed=>{warning.hidden=!failed;});

  /** The wheels share the pedal clock; the upper body follows the original soundtrack. */
  function pose(t) {const a=phaseOf(t);cycle(a);rider(a,t,laugh.state);coast(a,t);}
  const snapshot=k.seal(root,()=>pose(0));

  /** Schedule a redraw even with a stopped pedal clock. */
  function wake() {dirty=true;if(!handle&&!document.hidden)handle=requestAnimationFrame(tick);}

  /** Keep a comfortable fit at home in portrait as well as landscape. */
  function camera() {
    const fov=33*rad,target=[-.02,1.29,-.06],spread=Math.max(4.19,5.55/aspect);
    const d=spread/(2*Math.tan(fov/2))/zoom,c=Math.cos(pitch);
    return {eye:k.add(target,[d*c*Math.sin(yaw),d*Math.sin(pitch),d*c*Math.cos(yaw)]),target,up:[0,1,0],near:.05,far:60,fov};
  }

  /** Project the plinth footprint onto the studio floor for a camera-correct soft shadow. */
  function shadowPose(cam) {
    const f=k.unit(k.sub(cam.target,cam.eye)),r=k.unit(k.cross(f,cam.up)),u=k.cross(r,f),lens=cssHeight/(2*Math.tan(cam.fov/2));
    const project=p=>{const q=k.sub(p,cam.eye),z=k.dot(q,f);return [cssWidth/2+lens*k.dot(q,r)/z,cssHeight/2-lens*k.dot(q,u)/z];};
    const y=-.34,center=project([-.03,y,-.09]),a=k.mul(k.sub(project([2.43,y,-.05]),project([-2.43,y,-.05])),.5),b=k.mul(k.sub(project([0,y,1.55]),project([0,y,-1.65])),.5);
    const xx=a[0]*a[0]+b[0]*b[0],yy=a[1]*a[1]+b[1]*b[1],xy=a[0]*a[1]+b[0]*b[1],disc=Math.hypot(xx-yy,2*xy);
    Object.assign(shadow.style,{left:`${center[0]}px`,top:`${center[1]}px`,width:`${2.4*Math.sqrt((xx+yy+disc)/2)}px`,height:`${2.55*Math.sqrt(Math.max(2,(xx+yy-disc)/2))}px`,transform:`translate(-50%,-50%) rotate(${Math.atan2(2*xy,xx-yy)/2}rad)`});
  }

  /** Update compass and observation notes only when their displayed values change. */
  function updateCompass() {
    const degree=(Math.round(yaw/rad)%360+360)%360,text=`方位 ${String(degree).padStart(3,'0')}°`;
    if(text!==bearingText){bearingText=text;bearing.textContent=text;needle.setAttribute('transform',`rotate(${degree} 15 15)`);}
    const facing=Math.sin(yaw),key=facing>.77?'front':facing<-.68?'back':Math.abs(facing)<.19?'side':'studio';
    if(key!==noteKey){noteKey=key;id('note-view').textContent=notes[key][0];id('note-copy').textContent=notes[key][1];}
  }

  /** Traverse the shortest arc between presets, never rewinding the pedals. */
  function stepFlight(stamp) {
    if(!flight)return;
    const v=k.clamp((stamp-flight.start)/400,0,1),s=v*v*(3-2*v);
    yaw=flight.yaw0+flight.dy*s;pitch=flight.pitch0+(flight.pitch1-flight.pitch0)*s;
    if(v===1)flight=null;dirty=true;
  }

  /** Stop requesting frames when both the camera and the model are still. */
  function tick(stamp) {
    handle=0;const dt=last===null?0:Math.min(.18,Math.max(0,(stamp-last)/1000));last=stamp;
    if(playing&&dt){time+=dt*rate;laugh.advance(dt);poseDirty=true;dirty=true;}
    if(orbit&&dt){yaw+=dt*.31;dirty=true;}
    stepFlight(stamp);
    const interval=render.kind==='canvas'?1000/27:1000/64;
    if(dirty&&(stamp-lastPaint>=interval || (!playing&&!orbit&&!flight))){
      if(poseDirty){pose(time);poseDirty=false;}
      const cam=camera();render.render(snapshot(),cam);shadowPose(cam);updateCompass();dirty=false;lastPaint=stamp;
    }
    if(playing||orbit||flight||dirty){if(!document.hidden)handle=requestAnimationFrame(tick);}else last=null;
  }

  /** Change resolution, not camera aspect, when falling back to software rendering. */
  function resize() {
    const rect=stage.getBoundingClientRect();cssWidth=Math.max(1,rect.width);cssHeight=Math.max(1,rect.height);aspect=cssWidth/cssHeight;
    const dpr=render.kind==='webgl'?Math.min(devicePixelRatio||1,1.85):Math.min(devicePixelRatio||1,1.16,920/cssWidth);
    const w=Math.max(1,Math.round(cssWidth*dpr)),h=Math.max(1,Math.round(cssHeight*dpr));
    if(canvas.width!==w)canvas.width=w;if(canvas.height!==h)canvas.height=h;wake();
  }

  /** Reflect both motion state and cadence without announcing every animation frame. */
  function playback(announce=false) {
    id('play-text').textContent=playing?'暂停骑行':'继续骑行';id('play').setAttribute('aria-label',playing?'暂停骑行':'继续骑行');
    id('play-icon').setAttribute('d',playing?'M3 2h3.4v12H3Zm6.6 0H13v12H9.6Z':'M3 1.4 14 8 3 14.6Z');
    id('cadence').textContent=playing?`${Math.round(rpmBase*rate)} RPM`:'静帧观察';id('cadence').classList.toggle('still',!playing);
    for(const b of rateButtons)b.setAttribute('aria-pressed',String(Number(b.dataset.rate)===rate));
    stage.classList.toggle('laughing',rate===1.5);
    id('take-label').textContent=rate===1.5?'原声特写 / 捧腹大笑':'PLATE / 360°';
    laugh.setRunning(playing&&!document.hidden);
    if(announce)status.textContent=!playing?'骑行和原声已暂停，仍可转动镜头。':rate===1.5?'1.5 倍速：双手离把捧腹，跟随视频原声大笑。':`正在骑行，${rate} 倍速。`;wake();
  }
  const togglePlay=()=>{playing=!playing;last=null;playback(true);};

  /** Separate camera automation from rider playback. */
  function auto(value) {orbit=value;id('orbit').setAttribute('aria-pressed',String(value));}
  /** Keep preset selection truthful after a manual camera move. */
  function markView(key) {chosen=key;for(const b of viewButtons)b.setAttribute('aria-pressed',String(b.dataset.view===chosen));}
  /** Hand control back from a preset transition or a turntable rotation. */
  function manual() {auto(false);flight=null;markView('');}

  /** Clamp elevation above the table, but allow any number of horizontal revolutions. */
  function turn(dx,dy) {manual();yaw-=dx*.0080;pitch=k.clamp(pitch+dy*.0066,2.5*rad,70*rad);wake();}
  /** Share one clamped lens setting across wheel, pinch, keyboard, and slider. */
  function magnify(amount) {zoom=k.clamp(amount,.72,1.78);const pct=Math.round(zoom*100);zoomSlider.value=String(pct);id('zoom-out').textContent=`${pct}%`;wake();}

  /** Select an analytic orbit camera; reduced-motion users get an instant cut. */
  function preset(key,home=false) {
    const v=views[key],dest=v.yaw*rad,dy=Math.atan2(Math.sin(dest-yaw),Math.cos(dest-yaw));
    auto(false);markView(key);if(home)magnify(1);
    if(motion.matches){flight=null;yaw+=dy;pitch=v.pitch*rad;}else flight={start:performance.now(),yaw0:yaw,pitch0:pitch,dy,pitch1:v.pitch*rad};
    status.textContent=`${home?'镜头已复位':viewButtons.find(b=>b.dataset.view===key).textContent+'视角'}。`;wake();
  }

  const distance=()=>{const [a,b]=pointers.values();return a&&b?Math.hypot(a.x-b.x,a.y-b.y):0;};
  canvas.addEventListener('pointerdown',e=>{
    if(e.button!==0||pointers.size>=2)return;
    canvas.focus({preventScroll:true});canvas.setPointerCapture(e.pointerId);pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});canvas.classList.add('dragging');
    if(orbit||flight){manual();wake();}
  });
  canvas.addEventListener('pointermove',e=>{
    const prev=pointers.get(e.pointerId);if(!prev)return;
    const oldDistance=distance(),next={x:e.clientX,y:e.clientY};pointers.set(e.pointerId,next);
    if(pointers.size===1)turn(next.x-prev.x,next.y-prev.y);else if(oldDistance>3&&distance()>3)magnify(zoom*distance()/oldDistance);
  });
  for(const event of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(event,e=>{pointers.delete(e.pointerId);if(!pointers.size)canvas.classList.remove('dragging');});
  canvas.addEventListener('wheel',e=>{e.preventDefault();const dy=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?cssHeight:1);magnify(zoom*Math.exp(-k.clamp(dy,-240,240)*.00135));},{passive:false});
  for(const b of viewButtons)b.addEventListener('click',()=>preset(b.dataset.view));
  /** The laugh button is an explicit play gesture, including when inspecting a still frame. */
  function chooseRate(next) {
    const replay=next===1.5&&rate===next;rate=next;
    if(next===1.5&&!playing){playing=true;last=null;}
    laugh.select(next===1.5,playing&&!document.hidden,replay);
    playback(true);
  }
  for(const b of rateButtons)b.addEventListener('click',()=>chooseRate(Number(b.dataset.rate)));
  warning.addEventListener('click',()=>laugh.retry());
  sound.addEventListener('click',()=>{
    voice.muted=!voice.muted;sound.setAttribute('aria-pressed',String(voice.muted));
    sound.title=voice.muted?'打开原声':'静音原声';sound.setAttribute('aria-label',sound.title);
    if(!voice.muted)laugh.retry();
  });
  id('play').addEventListener('click',togglePlay);id('home').addEventListener('click',()=>preset('studio',true));
  id('orbit').addEventListener('click',()=>{flight=null;auto(!orbit);if(orbit)markView('');status.textContent=orbit?'自动环绕已开启。':'自动环绕已关闭。';wake();});
  id('closer').addEventListener('click',()=>magnify(zoom+.12));id('farther').addEventListener('click',()=>magnify(zoom-.12));zoomSlider.addEventListener('input',()=>magnify(Number(zoomSlider.value)/100));
  const keys={ArrowLeft:()=>turn(12,0),ArrowRight:()=>turn(-12,0),ArrowUp:()=>turn(0,9),ArrowDown:()=>turn(0,-9),'+':()=>magnify(zoom+.08),'=':()=>magnify(zoom+.08),'-':()=>magnify(zoom-.08),r:()=>preset('studio',true),R:()=>preset('studio',true),' ':togglePlay};
  canvas.addEventListener('keydown',e=>{if(e.ctrlKey||e.metaKey||e.altKey||!Object.hasOwn(keys,e.key))return;e.preventDefault();if(e.key!==' '||!e.repeat)keys[e.key]();});
  document.addEventListener('visibilitychange',()=>{cancelAnimationFrame(handle);handle=0;last=null;laugh.setRunning(playing&&!document.hidden);if(!document.hidden)wake();});
  motion.addEventListener('change',e=>{if(e.matches){playing=false;auto(false);flight=null;playback();}});
  id('engine').textContent=render.kind==='webgl'?'WEBGL / 本地渲染':'CANVAS 3D / 本地渲染';
  new ResizeObserver(resize).observe(stage);resize();playback();
}
try {openStudio();}catch(error){document.getElementById('fault').hidden=false;console.error(error);}
