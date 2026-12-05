/** Construct reusable meshes, articulated transforms, and color-batched rigid parts. */
function createKit() {
  const I = () => new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]);
  const zero = [0,0,0], one = [1,1,1], TAU = 2*Math.PI, cache = new Map();
  let recording = false;
  const add = (a,b) => a.map((x,i)=>x+b[i]);
  const sub = (a,b) => a.map((x,i)=>x-b[i]);
  const mul = (a,k) => a.map(x=>x*k);
  const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const unit = a => mul(a,1/(Math.hypot(...a)||1));
  const mix = (a,b,t) => a.map((x,i)=>x+(b[i]-x)*t);
  const clamp = (v,a,b) => Math.max(a,Math.min(v,b));
  const tint = c => typeof c==='string' ? [1,3,5].map(i=>parseInt(c.slice(i,i+2),16)/255) : c;
  const point = (m,p) => [0,1,2].map(i=>m[i]*p[0]+m[i+4]*p[1]+m[i+8]*p[2]+m[i+12]);
  const memo = (key,build) => { if (!cache.has(key)) cache.set(key,build()); return cache.get(key); };

  /** Compose column-major transforms without allocating during world updates. */
  function product(a,b,out=I()) {
    for(let c=0;c<4;c++) for(let r=0;r<4;r++) out[4*c+r]=a[r]*b[4*c]+a[4+r]*b[4*c+1]+a[8+r]*b[4*c+2]+a[12+r]*b[4*c+3];
    return out;
  }

  /** Attach a rigid coordinate system to its parent. */
  function group(parent=null) {
    const node={children:[],local:I(),world:I(),moving:false,dirty:true};
    if(parent) parent.children.push(node);
    return node;
  }

  /** Set basis columns directly; cylinders and face features need arbitrary axes. */
  function axes(node,p,x,y,z) {
    const m=node.local;
    for(let i=0;i<3;i++){m[i]=x[i];m[4+i]=y[i];m[8+i]=z[i];m[12+i]=p[i];}
    node.dirty=true; if(recording) node.moving=true;
    return node;
  }

  /** Set T · Rz · Ry · Rx · S in a node's parent coordinates. */
  function place(node,p=zero,r=zero,s=one) {
    const [x,y,z]=r, cx=Math.cos(x),cy=Math.cos(y),cz=Math.cos(z),sx=Math.sin(x),sy=Math.sin(y),sz=Math.sin(z);
    return axes(node,p,mul([cz*cy,sz*cy,-sy],s[0]),mul([cz*sy*sx-sz*cx,sz*sy*sx+cz*cx,cy*sx],s[1]),mul([cz*sy*cx+sz*sx,sz*sy*cx-cz*sx,cy*cx],s[2]));
  }

  /** Fill omitted normals with area-weighted neighboring face normals. */
  function meshData(positions,indices,normals=null,colors=null) {
    const p=Float32Array.from(positions),ix=Uint16Array.from(indices);
    if(p.length/3>65535) throw new RangeError('A single mesh is too large.');
    const n=normals ? Float32Array.from(normals) : new Float32Array(p.length);
    if(!normals){
      for(let i=0;i<ix.length;i+=3){
        const [a,b,c]=[ix[i],ix[i+1],ix[i+2]].map(v=>v*3), u=sub(p.subarray(b,b+3),p.subarray(a,a+3)),v=sub(p.subarray(c,c+3),p.subarray(a,a+3)),f=cross(u,v);
        for(const k of [a,b,c]) for(let j=0;j<3;j++) n[k+j]+=f[j];
      }
      for(let i=0;i<n.length;i+=3) n.set(unit(n.subarray(i,i+3)),i);
    }
    return {positions:p,indices:ix,normals:n,colors:colors ? Float32Array.from(colors) : null,version:0};
  }

  /** Sample an indexed rectangular parameter domain, including seam endpoints. */
  function grid(rows,cols,sample) {
    const p=[],n=[],c=[],ix=[];
    for(let i=0;i<=rows;i++) for(let j=0;j<=cols;j++){
      const v=sample(i/rows,j/cols);p.push(...v.p); if(v.n)n.push(...v.n);if(v.c)c.push(...v.c);
      if(i<rows && j<cols){const a=i*(cols+1)+j,b=a+cols+1;ix.push(a,b,a+1,a+1,b,b+1);}
    }
    return meshData(p,ix,n.length?n:null,c.length?c:null);
  }

  /** Bind material and transform to one mesh. */
  function shape(parent,mesh,color,p=zero,r=zero,s=one) {
    const node=place(group(parent),p,r,s);node.mesh=mesh;node.color=tint(color);return node;
  }

  /** Use a shared smooth sphere with any three principal radii. */
  function ellipsoid(parent,p,radii,color,r=zero) {
    const mesh=memo('sphere',()=>grid(12,20,(a,b)=>{const h=(a-.5)*Math.PI,t=b*TAU,v=[Math.cos(h)*Math.cos(t),Math.sin(h),Math.cos(h)*Math.sin(t)];return {p:v,n:v};}));
    return shape(parent,mesh,color,p,r,radii);
  }

  /** Build a hard-edged box with independent face normals. */
  function box(parent,p,size,color,r=zero) {
    const mesh=memo('box',()=>{
      const ps=[],ns=[],ix=[];
      for(let axis=0;axis<3;axis++) for(const sign of [-1,1]){
        const a=ps.length/3,n=[0,0,0];n[axis]=sign;
        for(const [u,v] of [[-1,-1],[1,-1],[1,1],[-1,1]]){const q=[0,0,0];q[axis]=sign*.5;q[(axis+1)%3]=u*.5;q[(axis+2)%3]=v*.5;ps.push(...q);ns.push(...n);}
        ix.push(a,a+1,a+2,a,a+2,a+3);
      }
      return meshData(ps,ix,ns);
    });return shape(parent,mesh,color,p,r,size);
  }

  /** Make a capped, optionally tapered cylinder along two arbitrary endpoints. */
  function rod(parent,a,b,radius,color,radius2=radius,sides=12) {
    const ratio=radius2/radius,key=`frustum:${sides}:${ratio.toFixed(5)}`;
    const mesh=memo(key,()=>{
      const body=grid(1,sides,(h,k)=>{const t=k*TAU,c=Math.cos(t),s=Math.sin(t),rad=1+(ratio-1)*h;return {p:[c*rad,h-.5,s*rad],n:unit([c,1-ratio,s])};});
      const ps=[...body.positions],ns=[...body.normals],ix=[...body.indices];
      for(const cap of [0,1]){const first=ps.length/3,rad=cap?ratio:1,n=[0,cap?1:-1,0];ps.push(0,cap-.5,0);ns.push(...n);for(let i=0;i<=sides;i++){const t=i/sides*TAU;ps.push(rad*Math.cos(t),cap-.5,rad*Math.sin(t));ns.push(...n);if(i)ix.push(first,first+i,first+i+1);}}
      return meshData(ps,ix,ns);
    });
    const d=sub(b,a),y=unit(d),x=unit(cross(y,Math.abs(y[2])>.93?[1,0,0]:[0,0,1])),z=cross(x,y);
    return axes(shape(parent,mesh,color),mix(a,b,.5),mul(x,radius),d,mul(z,radius));
  }

  /** Revolve a small circular section around the wheel's Z axle. */
  function torus(parent,p,major,minor,color,r=zero,segments=48,sides=8) {
    const mesh=memo(`torus:${major}:${minor}:${segments}:${sides}`,()=>grid(segments,sides,(a,b)=>{
      const u=a*TAU,v=b*TAU,cu=Math.cos(u),su=Math.sin(u),cv=Math.cos(v),sv=Math.sin(v),radius=major+minor*cv;
      return {p:[radius*cu,radius*su,minor*sv],n:[cv*cu,cv*su,sv]};
    }));return shape(parent,mesh,color,p,r);
  }

  /** Parallel-transport the ring basis so a bending limb never twists at a pole. */
  function sweep(points,radii,sides=12,target=null) {
    const count=points.length,r=typeof radii==='number'?Array(count).fill(radii):radii;
    if(!target){const ix=[];for(let i=0;i<count-1;i++)for(let j=0;j<sides;j++){const a=i*sides+j,b=i*sides+(j+1)%sides;ix.push(a,a+sides,b,b,a+sides,b+sides);}target={positions:new Float32Array(count*sides*3),normals:new Float32Array(count*sides*3),indices:Uint16Array.from(ix),colors:null,version:0};}
    let basis=null;
    for(let i=0;i<count;i++){
      const i0=Math.max(0,i-1),i1=Math.min(count-1,i+1),delta=sub(points[i1],points[i0]),t=unit(delta);
      basis=basis ? unit(sub(basis,mul(t,dot(t,basis)))) : unit(cross(t,Math.abs(t[2])<.85?[0,0,1]:[0,1,0]));
      const v=cross(t,basis),slope=(r[i1]-r[i0])/(Math.hypot(...delta)||1);
      for(let j=0;j<sides;j++){
        const a=j/sides*TAU,q=add(mul(basis,Math.cos(a)),mul(v,Math.sin(a))),k=(i*sides+j)*3;
        target.positions.set(add(points[i],mul(q,r[i])),k);target.normals.set(unit(sub(q,mul(t,slope))),k);
      }
    }
    target.version++;return target;
  }

  /** Attach an open continuous tube along a polyline. */
  function tube(parent,points,radii,color,sides=10) {return shape(parent,sweep(points,radii,sides),color);}

  /** Transform static normals correctly even across unequal scales. */
  function normalBasis(m) {
    const a=m.slice(0,3),b=m.slice(4,7),c=m.slice(8,11);return [cross(b,c),cross(c,a),cross(a,b)];
  }

  /** Batch rigid geometry per moving joint, leaving deforming vertex streams separate. */
  function seal(root,probe) {
    recording=true;try{probe();}finally{recording=false;}
    const objects=[],batches=new Map(),nodes=[];
    const fresh=()=>({p:[],n:[],c:[],ix:[]});
    /** Bake positions and inverse-transpose normals in the next moving ancestor’s space. */
    function pack(node,anchor,rel){
      const mesh=node.mesh;
      if(mesh.dynamic){objects.push({mesh,color:node.color,matrix:node.world});return;}
      const list=batches.get(anchor)||[];batches.set(anchor,list);
      if(!list.length||list.at(-1).p.length+mesh.positions.length>58000*3)list.push(fresh());
      const batch=list.at(-1),offset=batch.p.length/3,B=normalBasis(rel);
      for(let k=0;k<mesh.positions.length;k+=3){
        const q=mesh.positions.subarray(k,k+3),n=mesh.normals.subarray(k,k+3);
        batch.p.push(...point(rel,q));batch.n.push(...unit([0,1,2].map(i=>B[0][i]*n[0]+B[1][i]*n[1]+B[2][i]*n[2])));
        for(let j=0;j<3;j++)batch.c.push(node.color[j]*(mesh.colors?mesh.colors[k+j]:1));
      }
      for(const v of mesh.indices)batch.ix.push(offset+v);
    }
    /** Record parent-before-child order and split a rigid batch at each moving joint. */
    function walk(node,parent,anchor,rel){
      nodes.push([node,parent]);
      if(node.moving){anchor=node;rel=I();}else rel=product(rel,node.local);
      if(node.mesh)pack(node,anchor,rel);
      for(const child of node.children)walk(child,node,anchor,rel);
    }
    walk(root,null,root,I());
    for(const [anchor,list] of batches)for(const b of list)objects.push({mesh:meshData(b.p,b.ix,b.n,b.c),color:one,matrix:anchor.world});
    return ()=>{
      for(const [n,p] of nodes){n.changed=n.dirty||Boolean(p&&p.changed);if(n.changed){if(p)product(p.world,n.local,n.world);else n.world.set(n.local);n.dirty=false;}}
      return objects;
    };
  }
  return {group,place,axes,shape,ellipsoid,box,rod,torus,tube,meshData,grid,sweep,seal,tint,point,add,sub,mul,dot,cross,unit,mix,clamp};
}
