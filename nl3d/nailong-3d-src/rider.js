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

  const up=[0,1,0], forward=[1,0,0], origin=[0,0,0];
  const blend=(a,b,t)=>a+(b-a)*t;

  /** Start and end each gesture with zero velocity, including a reversed transfer. */
  function ease(lo,hi,value) {
    const t=k.clamp((value-lo)/(hi-lo),0,1);return t*t*(3-2*t);
  }

  /** Keep one indexed surface and interpolate its authored normals as well as its vertices. */
  function morph(parent,neutral,opened,color) {
    const p0=neutral.positions.slice(),n0=neutral.normals.slice();
    const p1=opened.positions,n1=opened.normals;
    neutral.dynamic=true;k.shape(parent,neutral,color);
    let last=0;
    return function deform(amount) {
      if(amount===last)return;
      for(let i=0;i<p0.length;i+=3){
        const nx=blend(n0[i],n1[i],amount),ny=blend(n0[i+1],n1[i+1],amount),nz=blend(n0[i+2],n1[i+2],amount);
        const norm=amount===0?1:1/(Math.hypot(nx,ny,nz)||1);
        neutral.normals[i]=nx*norm;neutral.normals[i+1]=ny*norm;neutral.normals[i+2]=nz*norm;
        for(let j=i;j<i+3;j++)neutral.positions[j]=blend(p0[j],p1[j],amount);
      }
      neutral.version++;last=amount;
    };
  }

  /** Use identical angular samples for the skin, mouth opening and inner lip edge. */
  function makeFace() {
    const sides=64,halfSteps=13,width=TAU*halfSteps/sides,floor=1.03,brow=1.465,updates=[];
    const seam=t=>1.341+.027*Math.min(1,Math.abs(t)/.53)**2;
    const fan=t=>Math.max(0,1-(t/width)**2)**.83;

    /** Lift the corners and lower the jaw along the existing facial profile. */
    function lipEdge(t,top,open) {
      const cheek=.047*Math.exp(-(((Math.abs(t)-1.04)/.35)**2));
      return seam(t)+open*(cheek+(top?.041:-.205)*fan(t));
    }

    /** Bake the original skin gradient into the continuous face and crown. */
    function paintSkin(h,t,lift=0) {
      const v=h/H,s=surface(h,t,lift);s.c=v<.48?k.mix(gold,skin,v/.48):k.mix(skin,lemon,(v-.48)/.52);return s;
    }

    /** Pair two rest meshes once; the per-frame path only streams existing attributes. */
    function patch(rows,cols,sample,color) {
      const make=amount=>k.grid(rows,cols,(v,u)=>sample(v,u,amount));
      updates.push(morph(torso,make(0),make(1),color));
    }

    for(const [low,high,rows] of [[0,floor,34],[brow,H,12]])
      k.shape(torso,k.grid(rows,sides,(v,u)=>paintSkin(blend(low,high,v),(u-.5)*TAU)),white);
    for(const top of [false,true])patch(top?6:12,sides,(v,u,open)=>{
      const t=(u-.5)*TAU,edge=lipEdge(t,top,open);
      const h=top?blend(edge,brow,v):blend(floor,edge,v);
      return paintSkin(h,t,open*.013*fan(t)*(top?1-v:v)**6);
    },white);

    /** Join both lip rails with a recessed, shaded bowl that is visible from the side. */
    function cavity(v,t,open) {
      const span=fan(t),h=blend(lipEdge(t,false,open),lipEdge(t,true,open),v);
      const s=surface(h,t,open*.013*span),inset=open*.148*span*Math.sin(Math.PI*v)**.83;
      s.p=k.sub(s.p,k.mul([Math.cos(t),0,Math.sin(t)],inset));
      s.n=k.unit([Math.cos(t),1.25*span*Math.cos(v*Math.PI),Math.sin(t)]);
      return s;
    }
    const throat=k.tint('#482932'),lip=k.tint('#995650');
    patch(10,2*halfSteps,(v,u,open)=>{
      const t=width*(2*u-1),s=cavity(v,t,open);
      s.c=k.mix(throat,lip,.74*(1-v)**2+.16*(Math.abs(t)/width)**3);return s;
    },white);

    const tongueBase=k.tint('#b85d66'),tonguePink=k.tint('#f39a91');
    const hiddenTongue=surface(seam(0),0,-.015).p;
    patch(7,36,(r,u,open)=>{
      const z=r*Math.cos(TAU*u),rise=r*Math.sin(TAU*u),t=.83*z;
      const v=.234+.167*rise+.060*z*z,s=cavity(v,t,1),fullness=1-r*r;
      const groove=.22*Math.exp(-((z/.085)**2))*ease(-.5,.3,rise);
      const relief=.005+.040*fullness*(1-groove);
      s.p=open?k.add(s.p,[relief*Math.cos(t),.007*fullness,relief*Math.sin(t)]):hiddenTongue;
      s.n=k.unit([Math.cos(t),.64+.24*rise,Math.sin(t)+z*.26]);
      s.c=k.mix(tongueBase,tonguePink,.55+.40*fullness-groove);return s;
    },white);

    /** Turn the idle smile itself into the upper lip; its neutral center never spans the open mouth. */
    function smile(open) {
      const line=[],radii=[];
      for(let i=0;i<=26;i++){
        const x=i/13-1,t=x*blend(.53,width,open);
        line.push(surface(lipEdge(t,true,open),t,.006+open*.013*fan(t)).p);
        radii.push(.0035+(.006+open*.004)*(1-x*x));
      }
      return k.sweep(line,radii,8);
    }
    updates.push(morph(torso,smile(0),smile(1),'#805a32'));
    return amount=>{for(const update of updates)update(amount);};
  }
  const mouth=makeFace();
  const cream=k.tint('#ffefd3'),shadedCream=k.tint('#efd9b2');
  const belly=k.grid(14,70,(radius,u)=>{
    const t=u*TAU,c=Math.cos(t),s=Math.sin(t),y=.674+radius*(s>=0?.381*s:-.366*Math.pow(-s,.68)),az=radius*1.47*c;
    const v=surface(y,az,.0039);v.c=k.mix(shadedCream,cream,k.clamp((y-.3)/.64,0,1));return v;
  });k.shape(torso,belly,white);
  const lids=[];
  for(const sign of [-1,1]){
    const s=surface(1.495,sign*.681,.004),z=k.unit(k.cross(s.n,[0,1,0])),y=k.unit(k.cross(z,s.n));
    const socket=k.axes(k.group(torso),s.p,s.n,y,z),lid=k.group(socket),crease=k.group(socket);
    k.ellipsoid(lid,[0,0,0],[.030,.080,.066],'#6ba15a');
    k.ellipsoid(lid,[.014,.004,0],[.027,.073,.058],'#85bb68');
    k.ellipsoid(lid,[.037,.001,-sign*.006],[.019,.046,.033],'#232e27');
    k.ellipsoid(lid,[.053,.022,-sign*.015],[.006,.009,.0075],'#fff8da');
    const arc=[],radii=[];
    for(let i=0;i<=12;i++){
      const u=i/6-1;arc.push([-.015*u*u,.020-.045*u*u+.006*u*sign,.081*u]);
      radii.push(.003+.009*(1-u*u));
    }
    k.tube(crease,arc,radii,'#485039',10);
    lids.push({lid,crease,sign});
  }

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

  /** Parent the palm and every digit to one wrist; each digit uncurls before the lift. */
  function buildHand() {
    const palm=k.group(root),digits=[];
    k.ellipsoid(palm,origin,[.072,.050,.069],'#897b59',[0,0,-.15]);
    for(const dz of [-.042,.003,.045]){
      const x=.012-Math.abs(dz)*.18,radii=[.024,.025,.021,.014,.005];
      const digit=(points)=>k.sweep(points.map(([a,b])=>[x+a,b,dz]),radii,8);
      const curved=digit([[0,.008],[.044,.004],[.063,-.019],[.060,-.047],[.049,-.060]]);
      const relaxed=digit([[0,.008],[.042,.014],[.073,.012],[.094,.002],[.108,-.010]]);
      digits.push(morph(palm,curved,relaxed,'#807451'));
    }
    return {palm,digits};
  }

  const rigs=[-1,1].map(side=>{
    const shoe=k.group(root);k.shape(shoe,foot,white);
    const leg=limb([.115,.148,.146,.119,.111,.103,.091,.074,.056,.047],['#eabd40','#f6c742','#fbd24a','#fbd64e','#f8d04a','#efc448','#e8be4a','#d9b252','#c9a65a','#c1a35c']);
    const arm=limb([.105,.126,.119,.104,.095,.087,.078,.072,.059,.040],['#ffdb4d','#ffda4b','#fbd343','#f7cd42','#f4c53e','#edbb3b','#e7b440','#cb9d42','#a78a49','#837551']);
    const bar=[J.grip[0]-.007,J.grip[1]+.035,side*J.grip[2]];
    return {side,shoe,leg,arm,bar,...buildHand()};
  });

  /** Turn an authored surface direction through the moving torso. */
  function torsoVector(v) {
    return k.unit(k.sub(k.point(torso.local,v),k.point(torso.local,origin)));
  }

  /** Curl the forearm around the belly arc and maintain a single wrist-to-palm connection. */
  function poseArm(r,phase,mix,bow,energy) {
    const {side,bar,palm}=r,reach=ease(.065,.97,mix),fly=Math.sin(Math.PI*reach);
    const barWrist=[J.grip[0]-.031,J.grip[1]+.048,side*J.grip[2]];
    const shoulder=k.point(torso.local,[.165,.94,side*.300]);
    const barElbow=[-.006+.016*Math.sin(phase*2),1.81+.01*Math.cos(phase*2),side*.468];
    for(const digit of r.digits)digit(ease(0,.30,mix)*(1-.24*ease(.71,1,mix)));
    if(!mix){
      k.place(palm,bar);r.arm(bendPath(shoulder,barElbow,barWrist));return;
    }
    const h=.554+side*.039+.014*energy-.023*bow,theta=side*(.355-.099*bow);
    const contact=surface(h,theta,.049),target=k.point(torso.local,contact.p);
    const travel=k.add(k.mix(bar,target,reach),[.082*fly,.16*fly,side*.155*fly]);
    const across=torsoVector(k.sub(skinPoint(h+.002,theta-side*.033),skinPoint(h-.002,theta+side*.033)));
    const x=k.unit(k.mix(forward,across,reach)),normal=torsoVector(contact.n);
    const z=k.unit(k.cross(x,k.mix(up,normal,reach))),y=k.cross(z,x);
    k.axes(palm,travel,x,y,z);
    const wrist=k.point(palm.local,[-.024,.013,0]);
    const elbowH=.484-.018*bow,elbowAngle=side*1.24;
    const elbow=k.point(torso.local,surface(elbowH,elbowAngle,.116).p);
    const tilt=k.unit(k.cross(across,normal)),endY=k.cross(tilt,across);
    const endWrist=k.add(target,k.add(k.mul(across,-.024),k.mul(endY,.013)));
    const rest=bendPath(shoulder,barElbow,barWrist),hug=bendPath(shoulder,elbow,endWrist);
    for(const [i,t] of [[5,.19],[6,.43],[7,.67],[8,.86]]){
      const v=surface(blend(elbowH,h,t),blend(elbowAngle,theta,t),blend(.116,.065,t));
      hug[i]=k.point(torso.local,v.p);
    }
    const offset=k.sub(wrist,k.mix(barWrist,endWrist,reach));
    const points=rest.map((p,i)=>k.add(k.mix(p,hug[i],reach),k.mul(offset,(i/9)**1.4)));
    for(let i=1;i<9;i++)points[i][2]+=side*.088*fly*Math.sin(Math.PI*i/9);
    points[9]=wrist;r.arm(points);
  }

  /** Drive the voice, bow and reach independently of the pedal angles under both feet. */
  return function pose(phase,clock,laugh=null) {
    const mix=k.clamp(laugh?.mix??0,0,1),energy=k.clamp(laugh?.energy??0,0,1),bow=k.clamp(laugh?.bow??.32,0,1),sway=k.clamp(laugh?.sway??0,-1,1);
    const pulse=energy*(.85+.15*Math.sin((laugh?.time??0)*13.6));
    const lateral=.009*Math.sin(phase),lift=-.003+.004*Math.cos(phase*2),roll=.011*Math.sin(phase),lean=-.012-.012*Math.sin(phase*2-.35);
    k.place(torso,[J.seat[0],J.seat[1]+lift,lateral],[roll+mix*(.068*sway+.013*pulse),mix*.033*sway,lean+mix*(.167-.546*bow-.081*pulse)],
      [1+mix*(.025*bow+.028*pulse),1-mix*(.045*bow+.035*pulse),1+mix*.033*pulse]);
    const blink=(clock+1.38)%6.6,open=blink<.23?1-.91*Math.sin(blink*Math.PI/.23)**2:1,shut=ease(.055,.73,mix);
    for(const {lid,crease,sign} of lids){
      k.place(lid,[-.094*shut,-.006*shut,0],[sign*.055*shut,0,0],[1-.44*shut,open*(1-.91*shut),1]);
      k.place(crease,[blend(-.098,.020,shut),.008*shut,0],[sign*.045*shut,0,0],[1,1+.13*pulse*shut,1]);
    }
    mouth(mix*(.53+.39*energy+.08*bow));
    for(const r of rigs){
      const a=phase+(r.side<0?Math.PI:0),pedal=[J.hub[0]+J.throw*Math.cos(a),J.hub[1]-J.throw*Math.sin(a),r.side*J.pedalZ];
      const hip=k.point(torso.local,[.03,.165,r.side*.322]),ankle=k.add(pedal,[-.092,.086,0]);
      k.place(r.shoe,pedal);r.leg(bendPath(hip,kneeAt(hip,ankle,r.side),ankle));
      poseArm(r,phase,mix,bow,energy);
    }
  };
}
