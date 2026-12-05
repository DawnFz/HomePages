/** Build a low, open coastal maquette so the rider remains legible from every azimuth. */
function buildCoast(k,root,J) {
  const TAU=2*Math.PI,rx=2.43,rz=1.60,zc=-.05,white='#ffffff';
  const smooth=(a,b,x)=>{const t=k.clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);};
  const line=x=>-.817+.097*Math.sin(2.3*x)+.044*Math.cos(4*x+.4);
  const height=(x,z)=>-.074*(1-smooth(-.085,.084,z-line(x))) + .027*smooth(.55,.94,z)*(.65+.35*Math.sin(2*x+.3));
  const C=Object.fromEntries(Object.entries({deep:'#65b0a9',shallow:'#99ccba',foam:'#d4e0c3',beach:'#dad0a1',grass:'#adbd86',road:'#e8d09f',near:'#b3bd84',shade:'#697863'}).map(([a,b])=>[a,k.tint(b)]));

  /** Bake sand, shallow water and soft occlusion into the continuous ground surface. */
  function landColor(x,z) {
    const shore=z-line(x),v=.5+.5*Math.sin(4.1*x+2*z)*Math.cos(4.6*z-1.7*x);
    let c=k.mix(C.deep,C.shallow,smooth(-.58,-.06,shore)*.77+v*.12);
    c=k.mix(c,C.foam,smooth(-.085,-.020,shore));c=k.mix(c,C.beach,smooth(-.015,.068,shore));
    c=k.mix(c,C.grass,smooth(.055,.15,shore));c=k.mix(c,C.road,smooth(-.55,-.40,z));
    c=k.mix(c,C.near,smooth(.53+.042*Math.sin(3*x),.80+.043*Math.cos(x),z));
    c=c.map(q=>q*(.979+.029*v));
    const wide=.29*Math.exp(-(((x+.31)/1.06)**2)-(((z+.23)/.43)**2));
    return k.mix(c,C.shade,wide);
  }

  const normal=(x,z)=>k.unit([(height(x-.007,z)-height(x+.007,z))/.014,1,(height(x,z-.007)-height(x,z+.007))/.014]);
  const top=k.grid(65,33,(u,v)=>{const t=u*Math.PI,x=-rx*Math.cos(t),z=zc+(2*v-1)*rz*Math.sin(t);return {p:[x,height(x,z),z],n:normal(x,z),c:landColor(x,z)};});k.shape(root,top,white);

  /** Give the diorama a turned edge; the rim follows the water level around the back. */
  function band(low,high,loRadius,hiRadius,bottom,topColor) {
    const bottomC=k.tint(bottom),topC=k.tint(topColor);
    const mesh=k.grid(1,100,(v,u)=>{
      const t=TAU*u,c=Math.cos(t),s=Math.sin(t),r=loRadius+(hiRadius-loRadius)*v,x=rx*c,z=zc+rz*s;
      const y=typeof high==='function'?high(x,z):high,dy=y-low;
      return {p:[r*x,low+v*dy,zc+r*rz*s],n:k.unit([c/rx,-(hiRadius-loRadius)/(dy||1),s/rz]),c:k.mix(bottomC,topC,v)};
    });k.shape(root,mesh,white);
  }
  band(-.317,-.284,.970,.992,'#335952','#426c60');
  band(-.284,-.164,.992,1,'#547a68','#78957c');
  band(-.164,-.148,1,1,'#d8aa67','#edcc92');
  band(-.148,-.108,1,1.003,'#729680','#92ab90');
  band(-.108,height,1.003,1,'#baa97f','#ddcda2');

  /** Sharpen the darkest part of each tire contact without transparent, sorted geometry. */
  function contact(x) {
    const patch=k.grid(6,34,(r,u)=>{
      const a=u*TAU,px=x+r*.31*Math.cos(a),pz=r*.118*Math.sin(a),fade=(1-r*r)**3;
      return {p:[px,.0019,pz],n:[0,1,0],c:k.mix(landColor(px,pz),C.shade,.59*fade)};
    });k.shape(root,patch,white);
  }
  contact(J.rear[0]);contact(J.front[0]);

  const stone=k.grid(5,11,(v,u)=>{const h=(v-.5)*Math.PI,t=u*TAU,grain=1+.095*Math.sin(3*t+h)*Math.cos(2*h-t),n=[Math.cos(h)*Math.cos(t),Math.sin(h),Math.cos(h)*Math.sin(t)];return {p:k.mul(n,grain),n};});
  /** Embed a weathered stone halfway into the local bank. */
  function boulder(x,z,size,color,y=height(x,z)) {return k.shape(root,stone,color,[x,y,z],[.07,1.43*x,.11],size);}
  for(const [x,z,s] of [[-1.84,-.67,.17],[-1.66,-.72,.105],[-1.59,-.65,.055],[.81,-.70,.095],[.95,-.73,.067],[1.35,-1.04,.17],[1.79,-.95,.13],[-1.84,.75,.095],[2.01,.59,.078]])boulder(x,z,[s*1.2,s*.57,s*.81],'#acaa8e');

  /** Tiny distant stripes, railings and a warm lens make the landmark readable in profile. */
  function lighthouse(x,z) {
    boulder(x,z,[.36,.13,.24],'#aca384',-.034);boulder(x,z,[.30,.071,.21],'#a4b482',.037);
    const pole=(y,h,r1,r2,color,s=14)=>k.rod(root,[x,y,z],[x,h,z],r1,color,r2,s);
    pole(.078,.106,.153,.145,'#bcaa84');pole(.106,.285,.110,.100,'#f4e8c8');pole(.285,.401,.100,.093,'#ca7556');pole(.401,.547,.093,.083,'#f6e8c9');
    pole(.547,.569,.108,.110,'#58756c');pole(.57,.651,.072,.070,'#f4cb75');
    for(let i=0;i<6;i++){const a=i/6*TAU,dx=.073*Math.cos(a),dz=.073*Math.sin(a);k.rod(root,[x+dx,.57,z+dz],[x+dx,.652,z+dz],.006,'#608078',.006,6);}
    pole(.646,.668,.089,.091,'#667a6c');pole(.668,.746,.105,.014,'#b96b4e');pole(.744,.78,.009,.005,'#63766b',8);
    k.box(root,[x,.457,z+.090],[.034,.051,.009],'#688779');k.box(root,[x+.093,.204,z],[.009,.054,.034],'#6b8072');
  }
  lighthouse(1.59,-.92);

  /** Use a curved hull and a pair of creased sails rather than camera-facing sprites. */
  function dinghy() {
    const boat=k.group(root),hull=k.grid(3,24,(v,u)=>{const t=u*TAU,wide=.25+.75*Math.sin(v*Math.PI*.64);return {p:[.216*wide*Math.cos(t),v*.058,.080*wide*Math.sin(t)],n:k.unit([Math.cos(t)*.43,-.38+.38*v,Math.sin(t)]),c:k.mix(k.tint('#5a7970'),k.tint('#b57d54'),v)};});k.shape(boat,hull,white);
    k.ellipsoid(boat,[0,.055,0],[.203,.015,.074],'#d7bd8c');k.rod(boat,[-.011,.059,0],[-.012,.384,0],.0065,'#8e8768',.0045,7);
    for(const [width,apex,color] of [[-.174,.366,'#fff1cd'],[.142,.301,'#e8b88d']]){
      const sail=k.grid(4,4,(v,u)=>{const w=(1-v)*width,p=[-.013+w*u,.089+v*(apex-.089)+u*(1-v)*.004,.005+.032*Math.sin(u*Math.PI)*(1-v)];return {p,n:k.unit([-.13*Math.cos(u*Math.PI),.06,1])};});k.shape(boat,sail,color);
    }
    return boat;
  }
  const boat=dinghy();

  /** Low tapered beach grasses add scale without hiding the bike in a rear view. */
  function grassPatch(x,z,scale,seed) {
    const ps=[],ns=[],cs=[],ix=[],startY=height(x,z);
    for(let i=0;i<9;i++){
      const t=i*2.40+seed,w=(.013+.004*Math.sin(t))*scale,dx=Math.cos(t),dz=Math.sin(t),s=.08*scale;
      const h=scale*(.085+.072*(1+Math.sin(1.72*i+seed))*.5),base=[x+dx*.032,startY-.003,z+dz*.032],mid=[base[0]+dx*s*.37,startY+h*.63,base[2]+dz*s*.37],tip=[base[0]+dx*s,startY+h,base[2]+dz*s];
      const edge=[dz*w,0,-dx*w],a=ps.length/3;
      for(const [p,level] of [[k.sub(base,edge),0],[k.add(base,edge),0],[k.sub(mid,k.mul(edge,.68)),.65],[k.add(mid,k.mul(edge,.68)),.65],[tip,1]]){ps.push(...p);ns.push(...k.unit([dx*.54,.76,dz*.54]));cs.push(...k.mix(k.tint('#829c73'),k.tint(i%3?'#b5be87':'#d6c68b'),level));}
      ix.push(a,a+1,a+2,a+2,a+1,a+3,a+2,a+3,a+4);
    }
    k.shape(root,k.meshData(ps,ix,ns,cs),white);
  }
  for(const [i,g] of [[-2.01,.70,1.02],[-1.70,1.00,.79],[-.98,1.22,.72],[.20,1.23,.70],[1.46,.96,.83],[2.06,.64,.81],[-1.73,-.65,.86],[-.48,-.72,.64],[.79,-.58,.83],[1.86,-.60,.78]].entries())grassPatch(...g,i*.91);
  for(const [x,z,l] of [[-1.13,-1.30,.14],[-.74,-1.44,.09],[.25,-1.23,.19],[.47,-1.37,.13],[1.10,-1.21,.11],[-.20,-1.42,.125]]){
    const ps=[[x-l,-.070,z],[x-l*.3,-.070,z-.009],[x+l*.62,-.070,z+.002],[x+l,-.070,z+.006],[x-l*.22,-.070,z+.005]];k.shape(root,k.meshData(ps.flat(),[0,1,4,1,2,4,2,3,4],ps.flatMap(()=>[0,1,0])),'#c8dbbd');
  }

  const lane=[];
  for(let i=0;i<8;i++){
    const node=k.group(root),far=i%2===1;k.ellipsoid(node,[0,0,0],[far?.066:.095,.0026,.009],far?'#d0bd90':'#f5dfb5');lane.push({node,base:(i>>1)*1.11+(far?.35:0),z:far?-.41:.44});
  }

  /** The lane passes under the tires at their true circumferential speed. */
  return function moveSet(phase,time) {
    k.place(boat,[-1.18,-.079+.008*Math.sin(time*1.69),-1.20],[.066*Math.sin(time*1.41),-.27,.044*Math.cos(time*1.23)]);
    const period=4.44,d=phase*J.gear*J.wheelRadius;
    for(const item of lane){const x=((item.base-d)%period+period)%period-period/2,fade=.045+.955*smooth(0,.19,period/2-Math.abs(x));k.place(item.node,[x,.004,item.z],[0,0,0],[fade,1,fade]);}
  };
}
