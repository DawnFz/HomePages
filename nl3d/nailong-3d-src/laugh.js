/** Read time-aligned loudness and body motion independently of the bicycle cadence. */
function createLaughTrack(audio,clip,reportFailure) {
  const {fps,duration,frames}=clip,count=frames.length/3;
  const state={mix:0,energy:0,bow:0,sway:0,time:0};
  let enabled=false,running=false,requested=false,fallback=false,token=0,clipTime=0,velocity=0;

  /** Start only one media element; ignore completions belonging to a superseded mode. */
  function syncMedia(retry=false) {
    const want=enabled&&running;
    if(want===requested&&!retry)return;
    requested=want;const ticket=++token;
    if(!want){audio.pause();return;}
    fallback=false;reportFailure(false);
    const rejected=()=>{
      if(ticket!==token||!requested)return;
      fallback=true;reportFailure(true);
    };
    try {const p=audio.play();if(p)p.catch(rejected);}catch{rejected();}
  }

  /** A new selection restarts the film sound, not the arms' current position or velocity. */
  function select(value,advance,replay=false) {
    const restart=value&&(!enabled||replay);enabled=value;running=advance;
    if(restart){clipTime=0;if(audio.currentTime!==0)audio.currentTime=0;audio.playbackRate=1;fallback=false;}
    if(!value)reportFailure(false);
    syncMedia(value&&replay);
  }

  /** An exact critically damped spring gives continuous velocity even on mid-reach reversals. */
  function reach(dt) {
    const goal=enabled?1:0,w=enabled?7.7:8.5,offset=state.mix-goal,b=velocity+w*offset,e=Math.exp(-w*dt);
    state.mix=Math.max(0,Math.min(1,goal+(offset+b*dt)*e));velocity=(velocity-w*b*dt)*e;
    if(Math.abs(state.mix-goal)<.00055&&Math.abs(velocity)<.004){state.mix=goal;velocity=0;}
  }

  /** Interpolate sampled cues and blend the very end of the clip into its opening pose. */
  function cue(channel,t) {
    const x=Math.min(count-1,Math.max(0,t*fps)),a=Math.floor(x),b=Math.min(a+1,count-1),f=x-a;
    const sample=frames[3*a+channel]+f*(frames[3*b+channel]-frames[3*a+channel]);
    const tail=Math.max(0,Math.min(1,(t-duration+.18)/.18)),ease=tail*tail*(3-2*tail);
    return (sample+(frames[channel]-sample)*ease)/255;
  }

  /** Read the real audio playhead; keep a monotonic gesture clock across soundtrack loops. */
  function advance(dt) {
    if(!running||dt<=0)return;
    if(!enabled&&state.mix===0)return;
    reach(dt);
    const next=enabled?(fallback?(clipTime+dt)%duration:Math.min(duration,audio.currentTime)):clipTime;
    let delta=next-clipTime;if(delta<-duration/2)delta+=duration;
    state.time+=enabled?Math.max(0,delta):dt;clipTime=next;
    const follow=(v,target,speed)=>v+(target-v)*(-Math.expm1(-speed*dt));
    // On release, fade the last performed pose with the reach instead of straightening twice.
    if(enabled){
      state.energy=follow(state.energy,cue(0,clipTime),26);
      state.bow=follow(state.bow,cue(1,clipTime),15);
      state.sway=follow(state.sway,2*cue(2,clipTime)-1,13);
    }
    if(!enabled&&state.mix===0){state.energy=0;state.bow=0;state.sway=0;state.time=0;}
  }
  return {select,advance,state,
    setRunning(value){running=value;syncMedia();},
    retry(){if(enabled&&running)syncMedia(true);}
  };
}
