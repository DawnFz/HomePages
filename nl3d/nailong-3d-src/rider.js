/** Sculpt a single head-to-hip volume from front widths and side depths, then rig it. */
function buildRider(k,root,J) {
  const TAU=2*Math.PI,white='#ffffff',H=1.743;
  const torso=k.group(root),skin=k.tint('#ffda45'),gold=k.tint('#efba3b'),lemon=k.tint('#ffe65e');
  // [height over saddle, forward displacement, sagittal radius, frontal radius].
  const rings=[[0,.00,0,0],[.024,.025,.205,.234],[.08,.056,.368,.387],[.17,.085,.473,.488],[.32,.116,.548,.550],[.50,.142,.572,.573],[.68,.159,.522,.542],[.85,.173,.437,.464],[1.02,.218,.345,.374],[1.16,.278,.296,.313],[1.29,.315,.280,.284],[1.37,.349,.287,.279],[1.48,.365,.282,.280],[1.58,.363,.263,.263],[1.655,.355,.214,.220],[1.708,.349,.151,.161],[1.735,.343,.075,.082],[H,.342,0,0]];

  /** Hermite interpolation avoids a stack of visible straight-sided elliptical bands. */
  function profile(h) {
    h=k.clamp(h,0,H);let i=0;while(i<rings.length-2 && h>rings[i+1][0])i++;
    const a=rings[i],b=rings[i+1],before=rings[Math.max(0,i-1)],after=rings[Math.min(rings.length-1,i+2)];
    const span=b[0]-a[0],t=(h-a[0])/span,t2=t*t,t3=t2*t;
    return [1,2,3].map(j=>(2*t3-3*t2+1)*a[j]+(t3-2*t2+t)*span*(b[j]-before[j])/(b[0]-before[0])+(-2*t3+3*t2)*b[j]+(t3-t2)*span*(after[j]-a[j])/(after[0]-a[0]));
  }

  /** The subtle forward lip comes from the profile, not an attached dinosaur snout. */
  function skinPoint(h,t) {
    const [cx,rx,rz]=profile(h),c=Math.cos(t),snout=.046*Math.exp(-(((h-1.355)/.069)**2))*Math.max(0,c)**6;
    return [cx+.92*rx*c+snout,h,.95*rz*Math.sin(t)];
  }

  /** Lift painted-on details along the local surface normal, preserving the silhouette. */
  function surface(h,t,lift=0) {
    const dh=k.sub(skinPoint(Math.min(H,h+.0015),t),skinPoint(Math.max(0,h-.0015),t));
    const dt=k.sub(skinPoint(h,t+.002),skinPoint(h,t-.002)),n=h<=0?[0,-1,0]:h>=H?[0,1,0]:k.unit(k.cross(dh,dt));
    return {p:k.add(skinPoint(h,t),k.mul(n,lift)),n};
  }

  const body=k.grid(55,56,(v,u)=>{const h=v*H,s=surface(h,u*TAU);s.c=v<.48?k.mix(gold,skin,v/.48):k.mix(skin,lemon,(v-.48)/.52);return s;});
  k.shape(torso,body,white);
  const cream=k.tint('#ffefd3'),shadedCream=k.tint('#efd9b2');
  const belly=k.grid(14,70,(radius,u)=>{
    const t=u*TAU,c=Math.cos(t),s=Math.sin(t),y=.674+radius*(s>=0?.381*s:-.366*Math.pow(-s,.68)),az=radius*1.47*c;
    const v=surface(y,az,.0039);v.c=k.mix(shadedCream,cream,k.clamp((y-.3)/.64,0,1));return v;
  });k.shape(torso,belly,white);
  const lids=[];
  for(const sign of [-1,1]){
    const s=surface(1.495,sign*.681,.004),z=k.unit(k.cross(s.n,[0,1,0])),y=k.unit(k.cross(z,s.n));
    const socket=k.axes(k.group(torso),s.p,s.n,y,z),lid=k.group(socket);lids.push(lid);
    k.ellipsoid(lid,[0,0,0],[.030,.080,.066],'#6ba15a');
    k.ellipsoid(lid,[.014,.004,0],[.027,.073,.058],'#85bb68');
    k.ellipsoid(lid,[.037,.001,-sign*.006],[.019,.046,.033],'#232e27');
    k.ellipsoid(lid,[.053,.022,-sign*.015],[.006,.009,.0075],'#fff8da');
  }
  const lip=[],lipRadius=[];for(let i=0;i<=18;i++){const t=i/9-1;lip.push(surface(1.341+.027*t*t,t*.53,.006).p);lipRadius.push(.0035+.006*(1-t*t));}
  k.tube(torso,lip,lipRadius,'#805a32',8);

  /** Form a long flattened foot whose bottom rests exactly on the pedal surface. */
  function footMesh() {
    const rail=[[-.153,0,0],[-.140,.041,.041],[-.120,.059,.059],[-.089,.058,.067],[-.05,.047,.071],[.01,.034,.076],[.082,.028,.073],[.141,.022,.054],[.172,.015,.027],[.18,0,0]];
    return k.grid(rail.length-1,24,(v,u)=>{
      const i=Math.round(v*(rail.length-1)),[x,ry,rz]=rail[i],t=u*TAU,c=Math.cos(t),s=Math.sin(t);
      const [dx,dy,dz]=k.sub(rail[Math.min(rail.length-1,i+1)],rail[Math.max(0,i-1)]);
      return {p:[x,ry*(1+c),rz*s],n:i===0?[-1,0,0]:i===rail.length-1?[1,0,0]:k.unit(k.cross([0,-ry*s,rz*c],[dx,dy*(1+c),dz*s])),c:k.mix(k.tint('#d4b56b'),k.tint('#80765e'),k.clamp(v*1.16-.06,0,1))};
    });
  }
  const foot=footMesh();

  /** Use fixed ring topology, recoloring only the rest mesh; update its shape in place. */
  function limb(radii,colors) {
    const sides=16,mesh=k.sweep(radii.map((_,i)=>[0,-i*.1,0]),radii,sides);
    mesh.dynamic=true;mesh.colors=Float32Array.from(colors.flatMap(hex=>Array.from({length:sides},()=>k.tint(hex)).flat()));
    k.shape(root,mesh,white);
    return (points)=>k.sweep(points,radii,sides,mesh);
  }

  /** Round the junction at a knee or elbow without a seam between two segments. */
  function bendPath(a,b,c) {
    return [a,k.mix(a,b,.26),k.mix(a,b,.57),k.mix(a,b,.85),k.mix(k.mix(a,b,.94),k.mix(b,c,.06),.5),k.mix(b,c,.19),k.mix(b,c,.43),k.mix(b,c,.67),k.mix(b,c,.86),c];
  }

  /** Pick the forward, slightly outward knee solution of the two fixed-length bones. */
  function kneeAt(hip,ankle,side) {
    const delta=k.sub(ankle,hip),d=Math.hypot(...delta),v=k.unit(delta),bias=[1,0,side*.18],forward=k.unit(k.sub(bias,k.mul(v,k.dot(bias,v))));
    const thigh=.646,shin=.605,along=k.clamp((thigh*thigh-shin*shin+d*d)/(2*d),-thigh,thigh);
    return k.add(k.add(hip,k.mul(v,along)),k.mul(forward,Math.sqrt(Math.max(0,thigh*thigh-along*along))));
  }

  const rigs=[-1,1].map(side=>{
    const shoe=k.group(root);k.shape(shoe,foot,white);
    const leg=limb([.115,.148,.146,.119,.111,.103,.091,.074,.056,.047],['#eabd40','#f6c742','#fbd24a','#fbd64e','#f8d04a','#efc448','#e8be4a','#d9b252','#c9a65a','#c1a35c']);
    const arm=limb([.105,.126,.119,.104,.095,.087,.078,.072,.059,.040],['#ffdb4d','#ffda4b','#fbd343','#f7cd42','#f4c53e','#edbb3b','#e7b440','#cb9d42','#a78a49','#837551']);
    const hand=[J.grip[0]-.007,J.grip[1]+.035,side*J.grip[2]];
    k.ellipsoid(root,hand,[.072,.050,.069],'#897b59',[0,0,-.15]);
    for(const dz of [-.042,.003,.045]){
      const z=hand[2]+dz, x=hand[0]+.012-Math.abs(dz)*.18;
      k.tube(root,[[x,hand[1]+.008,z],[x+.044,hand[1]+.004,z],[x+.063,hand[1]-.019,z],[x+.060,hand[1]-.047,z],[x+.049,hand[1]-.060,z]],[.024,.025,.021,.014,.005],'#807451',8);
    }
    return {side,shoe,leg,arm};
  });

  /** Anchor the soles to opposite cranks and wrists to both fixed handlebar grips. */
  return function pose(phase,clock) {
    const lateral=.009*Math.sin(phase),lift=-.003+.004*Math.cos(phase*2),roll=.011*Math.sin(phase),lean=-.012-.012*Math.sin(phase*2-.35);
    k.place(torso,[J.seat[0],J.seat[1]+lift,lateral],[roll,0,lean]);
    const blink=(clock+1.38)%6.6,open=blink<.23?1-.91*Math.sin(blink*Math.PI/.23)**2:1;
    for(const lid of lids)k.place(lid,[0,0,0],[0,0,0],[1,open,1]);
    for(const r of rigs){
      const a=phase+(r.side<0?Math.PI:0),pedal=[J.hub[0]+J.throw*Math.cos(a),J.hub[1]-J.throw*Math.sin(a),r.side*J.pedalZ];
      const hip=k.point(torso.local,[.03,.165,r.side*.322]),ankle=k.add(pedal,[-.092,.086,0]);
      k.place(r.shoe,pedal);r.leg(bendPath(hip,kneeAt(hip,ankle,r.side),ankle));
      const shoulder=k.point(torso.local,[.165,.94,r.side*.300]),elbow=[-.006+.016*Math.sin(phase*2),1.81+.01*Math.cos(phase*2),r.side*.468],wrist=[J.grip[0]-.031,J.grip[1]+.048,r.side*J.grip[2]];
      r.arm(bendPath(shoulder,elbow,wrist));
    }
  };
}
