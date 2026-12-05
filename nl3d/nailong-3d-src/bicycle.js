/** Build the step-through bicycle and return its absolute, radian-based crank control. */
function buildBicycle(kit, root, J) {
  const frame = kit.group(root);
  const zero = [0, 0, 0];
  const tau = 2 * Math.PI;
  const sides = [-1, 1];
  const paint = {
    coral: '#dc745d', enamel: '#d68063', cream: '#fbe5af', tire: '#354f51',
    sidewall: '#eddbb5', rim: '#aebdb4', steel: '#849791', bright: '#cad1bf',
    iron: '#4c625e', spoke: '#8ea49f', farSpoke: '#718985', chain: '#485956',
    saddle: '#aa6944', piping: '#d59b6e', grip: '#926347', brass: '#d0a660',
    amber: '#f0ad4f', ruby: '#b04e44', glass: '#fff0bc', rubber: '#455952'
  };
  const chainZ = J.rear[2] + .158;
  const chainFront = .151, chainRear = chainFront / J.gear;
  const seatClamp = [J.seat[0] + .012, J.seat[1] - .127, J.seat[2]];
  const headLow = [.715, 1.035, 0], headHigh = [.555, 1.355, 0];

  /** Interpolate a point on a straight part. */
  function mix(a, b, t) {
    return a.map((v, i) => v + (b[i] - v) * t);
  }

  /** Sample a cubic bend including both fittings. */
  function bend(a, b, c, d, divisions = 10) {
    return Array.from({length: divisions + 1}, (_, i) => {
      const t = i / divisions, u = 1 - t;
      return a.map((v, axis) => u*u*u*v + 3*u*u*t*b[axis] + 3*u*t*t*c[axis] + t*t*t*d[axis]);
    });
  }

  /** Convert an angle in the wheel plane to a point at the specified axle depth. */
  function polar(r, angle, z = 0) {
    return [r * Math.cos(angle), r * Math.sin(angle), z];
  }

  /** Sample a circular arc for fenders and chain wraps. */
  function arc(r, a, b, count) {
    return Array.from({length: count + 1}, (_, i) => polar(r, a + (b - a) * i / count));
  }

  /** Add a short collar concentric with its host tube. */
  function collar(parent, a, b, from, to, radius, color) {
    kit.rod(parent, mix(a, b, from), mix(a, b, to), radius, color, radius, 14);
  }

  /** Lace each flange independently, alternating leading and trailing spokes. */
  function buildWheel(wheel, reflectorAngle) {
    const radius = J.wheelRadius, rollingRing = radius - .043, spokeRadius = radius - .082;
    kit.torus(wheel, zero, rollingRing, .043, paint.tire, zero, 52, 8);
    kit.torus(wheel, zero, spokeRadius, .0125, paint.rim, zero, 52, 8);
    kit.rod(wheel, [0,0,-.087], [0,0,.087], .030, paint.steel, .030, 16);
    for (const side of sides) {
      kit.torus(wheel, [0,0,side*.036], rollingRing - .006, .014, paint.sidewall, zero, 52, 6);
      kit.rod(wheel, [0,0,side*.061], [0,0,side*.074], .051, paint.bright, .051, 16);
    }
    const count = 20;
    for (let i = 0; i < count; i++) {
      const angle = tau * i / count;
      const side = sides[i % 2], lead = sides[Math.floor(i / 2) % 2];
      const flange = polar(.044, angle + lead * 1.12, side * .069);
      kit.rod(wheel, flange, polar(spokeRadius, angle, side * .006), .0046,
        side > 0 ? paint.spoke : paint.farSpoke, .0046, 6);
    }
    const clip = kit.group(wheel);
    kit.place(clip, polar(radius*.67, reflectorAngle), [0,0,reflectorAngle - Math.PI/2]);
    kit.box(clip, zero, [.105,.027,.027], paint.grip);
    for (const side of sides) {
      kit.box(clip, [0,0,side*.015], [.093,.020,.007], paint.amber);
    }
    const valveAngle = reflectorAngle + 2.55;
    kit.rod(wheel, polar(spokeRadius-.032,valveAngle), polar(spokeRadius,valveAngle), .0065, paint.iron, .0065, 8);
    kit.rod(wheel, polar(spokeRadius-.039,valveAngle), polar(spokeRadius-.029,valveAngle), .008, paint.brass, .008, 8);
  }

  /** Flatten the guard section across the tire and lay a stripe on its crown. */
  function buildFender(center, start, end, stayAngle) {
    const guard = kit.group(frame), r = J.wheelRadius + .032;
    kit.place(guard, center, zero, [1,1,3.45]);
    kit.tube(guard, arc(r, start, end, 28), .014, paint.enamel, 8);
    kit.tube(guard, arc(r+.013, start+.025, end-.025, 28), .0031, paint.cream, 6);
    const [x, y] = polar(r-.006, stayAngle);
    for (const side of sides) {
      kit.rod(frame, [center[0],center[1],side*.094], [center[0]+x,center[1]+y,side*.036], .006, paint.steel, .006, 6);
    }
  }

  /** Paint the open, curved frame and connect its stays clear of the wheels. */
  function buildFrame() {
    const seatLug = mix(J.hub, seatClamp, .86), stayLug = mix(J.hub, seatClamp, .79);
    kit.rod(frame, J.hub, seatLug, .037, paint.coral, .034, 16);
    kit.rod(frame, seatLug, seatClamp, .024, paint.bright, .024, 12);
    collar(frame, J.hub, seatLug, .94, .968, .0355, paint.cream);
    collar(frame, J.hub, seatLug, .98, 1.02, .039, paint.iron);
    kit.rod(frame, headLow, headHigh, .05, paint.coral, .052, 16);
    for (const [a,b,r,c] of [[-.04,.04,.055,paint.steel],[.10,.14,.052,paint.cream],
      [.83,.87,.053,paint.cream],[.97,1.045,.057,paint.bright]]) {
      collar(frame, headLow, headHigh, a, b, r, c);
    }
    const upper = bend(mix(J.hub,seatClamp,.64), [-.09,.823,0], [.015,.783,0], [.145,.807,0])
      .concat(bend([.145,.807,0],[.32,.839,0],[.473,1.022,0],mix(headLow,headHigh,.52)).slice(1));
    const lower = bend(J.hub,[.185,.543,0],[.405,.648,0],[.523,.800,0])
      .concat(bend([.523,.800,0],[.600,.899,0],[.662,.989,0],headLow).slice(1));
    kit.tube(frame, lower, .044, paint.coral, 14);
    kit.tube(frame, upper, .030, paint.coral, 12);
    for (const side of sides) {
      const stripe = lower.slice(2,-2).map(([x,y]) => [x,y+.005,side*.042]);
      kit.tube(frame, stripe, .0045, paint.cream, 6);
      const drop = [J.rear[0],J.rear[1],side*.108];
      const chainstay = bend(drop, [J.rear[0]+.29,J.rear[1]-.012,side*.133],
        [J.hub[0]-.20,J.hub[1]-.022,side*.133], [J.hub[0],J.hub[1],side*.053]);
      kit.tube(frame, chainstay, .019, paint.coral, 10);
      const seatstay = bend(drop, [J.rear[0]+.17,J.rear[1]+.19,side*.106],
        [stayLug[0]-.15,stayLug[1]-.14,side*.080], [stayLug[0],stayLug[1],side*.026]);
      kit.tube(frame, seatstay, .018, paint.coral, 10);
      const fork = bend([headLow[0],headLow[1]+.004,side*.035], [.781,.941,side*.096],
        [.859,.585,side*.100], [J.front[0],J.front[1],side*.096], 14);
      kit.tube(frame, fork, fork.map((_,i) => .031 - .014*i/(fork.length-1)), paint.coral, 12);
      for (const [hub,z] of [[J.front,.096],[J.rear,.108]]) {
        kit.rod(frame, [hub[0],hub[1],side*(z-.013)], [hub[0],hub[1],side*(z+.018)], .028, paint.bright, .028, 8);
      }
    }
    const badge = mix(headLow, headHigh, .55);
    kit.ellipsoid(frame, [badge[0]+.046,badge[1]+.017,0], [.011,.037,.022], paint.brass, [0,0,.43]);
  }

  /** Taper the leather pan toward its nose, keeping its apex on the rider's seat joint. */
  function buildSaddle() {
    const [x,y,z] = J.seat, pan = kit.group(frame);
    const sections = [[-.186,.002],[-.178,.064],[-.148,.112],[-.083,.134],[0,.140],
      [.046,.128],[.089,.094],[.125,.058],[.175,.044],[.201,.028],[.209,.002]];
    kit.place(pan, [x,y-.0462,z], zero, [1,.33,1]);
    kit.tube(pan, sections.map(([u]) => [u,0,0]), sections.map(([,w]) => w), paint.saddle, 16);
    for (const side of sides) {
      kit.tube(frame, sections.map(([u,w]) => [x+u,y-.047,z+side*w]), .0038, paint.piping, 6);
      const rails = bend([x-.117,y-.071,z+side*.065], [x-.105,y-.185,z+side*.049],
        [x+.10,y-.143,z+side*.046], [x+.136,y-.064,z+side*.025]);
      kit.tube(frame, rails, .009, paint.steel, 8);
    }
    kit.rod(frame, [seatClamp[0],seatClamp[1],z-.060], [seatClamp[0],seatClamp[1],z+.060], .019, paint.iron, .019, 12);
  }

  /** Fit swept bars with leather grips centered exactly on the two hand targets. */
  function buildCockpit() {
    const [x,y,width] = J.grip, center = [x+.048,y-.066,0];
    const extension = mix(headLow,headHigh,1.27);
    kit.tube(frame, bend(headHigh, extension, [extension[0]+.020,y-.073,0], center), .022, paint.bright, 12);
    kit.rod(frame,[center[0],center[1],-.025],[center[0],center[1],.025],.030,paint.iron,.030,14);
    for (const side of sides) {
      const inner = [x+.057,y-.002,side*(width-.032)], outer = [x-.057,y+.002,side*(width+.032)];
      const curve = bend(center, [x+.118,y-.067,side*.116], [x+.18,y-.009,side*.195], inner, 12);
      kit.tube(frame, curve, .015, paint.bright, 12);
      kit.rod(frame, inner, outer, .0265, paint.grip, .028, 14);
      collar(frame,inner,outer,-.05,.035,.028,paint.brass);
      collar(frame,inner,outer,.944,1.025,.029,paint.brass);
      const lever = bend(inner, [x+.105,y-.056,side*(width-.043)],
        [x+.014,y-.057,side*(width+.011)], [x-.024,y-.048,side*(width+.034)], 8);
      kit.tube(frame, lever, .0068, paint.iron, 8);
    }
    const cable = bend([x+.068,y-.03,width-.034], [x+.35,y-.072,.23],
      [x+.27,1.156,.16], [.795,1.014,.087], 16);
    kit.tube(frame, cable, .0055, paint.iron, 6);
    const bx = x+.115, by = y-.018, bz = -.162;
    kit.rod(frame,[bx,by-.032,bz],[bx,by,bz],.012,paint.iron,.012,10);
    kit.ellipsoid(frame,[bx,by+.008,bz],[.039,.029,.039],paint.brass);
    kit.rod(frame,[bx,by-.002,bz],[bx,by+.003,bz],.040,paint.bright,.040,16);
    kit.rod(frame,[bx-.019,by,bz],[bx-.049,by+.013,bz-.006],.006,paint.iron,.007,8);
  }

  /** Mount the headlamp and rear reflector just above the guards. */
  function buildLights() {
    const lamp = [.817,1.146,0];
    kit.rod(frame, [.686,1.064,0], [lamp[0],lamp[1]-.026,0], .010, paint.steel, .010, 8);
    kit.ellipsoid(frame, lamp, [.081,.050,.050], paint.iron);
    kit.rod(frame, [lamp[0]+.048,lamp[1],0], [lamp[0]+.069,lamp[1],0], .048, paint.bright, .046, 20);
    kit.rod(frame, [lamp[0]+.069,lamp[1],0], [lamp[0]+.076,lamp[1],0], .041, paint.glass, .037, 20);
    const angle = 2.94, [x,y] = J.rear;
    const socket = d => [x+d*Math.cos(angle),y+d*Math.sin(angle),0];
    kit.rod(frame, socket(J.wheelRadius+.032), socket(J.wheelRadius+.058), .030, paint.iron, .027, 14);
    kit.rod(frame, socket(J.wheelRadius+.058), socket(J.wheelRadius+.069), .0245, paint.ruby, .022, 14);
  }

  /** Build an open sprocket with individually readable teeth and a rotating spider. */
  function buildSprocket(parent, r, z, teeth, arms) {
    const edge = r*.079;
    kit.torus(parent, [0,0,z], r-edge*1.5, edge, paint.steel, zero, 48, 6);
    kit.rod(parent, [0,0,z-.012], [0,0,z+.010], r*.31, paint.iron, r*.31, 16);
    for (let i = 0; i < teeth; i++) {
      const a = tau*i/teeth;
      kit.box(parent, polar(r-edge*.36,a,z), [edge*1.4,edge*1.65,.014], paint.steel, [0,0,a]);
    }
    for (let i = 0; i < arms; i++) {
      const a = tau*i/arms;
      kit.tube(parent, [polar(r*.21,a+.46,z),polar(r*.55,a+.25,z),polar(r*.88,a,z)],
        [r*.113,r*.094,r*.064], paint.bright, 8);
    }
  }

  /** Use the common external tangents so the chain seats on both pitch circles. */
  function buildChain() {
    const front = J.hub, rear = J.rear, rf = chainFront, rr = chainRear;
    const dx = front[0]-rear[0], dy = front[1]-rear[1], distance = Math.hypot(dx,dy);
    const aim = Math.atan2(dy,dx), angle = Math.acos((rr-rf)/distance);
    const top = aim+angle, bottom = aim-angle;
    const on = (origin,r,a) => [origin[0]+r*Math.cos(a),origin[1]+r*Math.sin(a),chainZ];
    const onArc = (origin,r,a,b,count) => arc(r,a,b,count).map(([x,y]) => [origin[0]+x,origin[1]+y,chainZ]);
    const backTop = on(rear,rr,top), frontBottom = on(front,rf,bottom);
    const points = [backTop,...onArc(front,rf,top,bottom,22),...onArc(rear,rr,bottom,top-tau,14)];
    kit.tube(frame, points, .009, paint.chain, 8);
    kit.tube(frame, points.map(([x,y,z]) => [x,y,z+.006]), .0038, paint.rim, 6);
    const clip = kit.group(frame);
    kit.box(clip, [0,0,.010], [.035,.012,.006], paint.brass);
    for (const x of [-.011,.011]) {
      kit.rod(clip, [x,0,.012], [x,0,.015], .0037, paint.iron, .0037, 6);
    }
    const straight = Math.sqrt(distance*distance-(rf-rr)**2), frontWrap = 2*angle*rf;
    const perimeter = 2*straight + frontWrap + (tau-2*angle)*rr;
    const along = (origin,a,d) => [origin[0]+Math.cos(a)*d,origin[1]+Math.sin(a)*d,chainZ];
    /** Carry the brass joining link with the driven chain, including reverse scrubbing. */
    return function rollChain(phase) {
      let d = ((phase*rf + .23) % perimeter + perimeter) % perimeter;
      let pin, heading;
      if (d < straight) {
        heading = top - Math.PI/2;
        pin = along(backTop,heading,d);
      } else if ((d -= straight) < frontWrap) {
        const a = top-d/rf;
        pin = on(front,rf,a); heading = a-Math.PI/2;
      } else if ((d -= frontWrap) < straight) {
        heading = bottom-Math.PI/2;
        pin = along(frontBottom,heading,d);
      } else {
        const a = bottom-(d-straight)/rr;
        pin = on(rear,rr,a); heading = a-Math.PI/2;
      }
      kit.place(clip,pin,[0,0,heading]);
    };
  }

  /** Set the deck at local Y=0 so the sole contacts the center of a level platform. */
  function buildPedal(side) {
    const pedal = kit.group(root);
    kit.box(pedal, [0,-.015,0], [.160,.022,.150], paint.steel);
    kit.box(pedal, [0,-.005,0], [.147,.010,.140], paint.rubber);
    for (const end of sides) kit.box(pedal,[end*.081,-.016,0],[.005,.011,.100],paint.amber);
    kit.rod(pedal, [0,-.012,-side*.111], [0,-.012,-side*.062], .011, paint.bright, .011, 10);
    return pedal;
  }

  buildFrame();
  buildSaddle();
  buildCockpit();
  buildLights();
  buildFender(J.rear,.45,3.37,2.44);
  buildFender(J.front,.58,3.28,.89);
  const wheels = [J.rear,J.front].map((hub,i) => {
    const wheel = kit.group(root);
    buildWheel(wheel, [2.39,-.94][i]);
    return {wheel,hub};
  });
  kit.rod(wheels[0].wheel, [0,0,.072], [0,0,chainZ-J.rear[2]+.012], .025, paint.iron, .025, 12);
  buildSprocket(wheels[0].wheel, chainRear,chainZ-J.rear[2],10,4);
  const crank = kit.group(root);
  buildSprocket(crank,chainFront,chainZ-J.hub[2],18,5);
  kit.rod(frame,[J.hub[0],J.hub[1],-.090],[J.hub[0],J.hub[1],.090],.054,paint.coral,.054,16);
  kit.rod(crank,[0,0,-.169],[0,0,.169],.026,paint.iron,.026,12);
  const pedals = sides.map(side => {
    const length = J.throw * side, wrist = (J.pedalZ-.106)*side;
    kit.tube(crank, [[0,0,side*.169],[length*.19,0,side*.174],[length*.73,0,wrist],[length,0,wrist]],
      [.026,.025,.018,.020], paint.bright, 10);
    kit.rod(crank, [0,0,side*.163],[0,0,side*.183], .029,paint.iron,.023,12);
    kit.rod(crank, [length,0,wrist-side*.008],[length,0,wrist+side*.011], .020,paint.steel,.020,12);
    return {side,pedal:buildPedal(side)};
  });
  const rollChain = buildChain();

  /** Derive every moving part from the same absolute phase, without accumulated drift. */
  function pose(phase) {
    for (const {wheel,hub} of wheels) kit.place(wheel,hub,[0,0,-phase*J.gear]);
    kit.place(crank,J.hub,[0,0,-phase]);
    const dx = J.throw*Math.cos(phase), dy = -J.throw*Math.sin(phase);
    for (const {side,pedal} of pedals) {
      kit.place(pedal,[J.hub[0]+side*dx,J.hub[1]+side*dy,side*J.pedalZ],zero);
    }
    rollChain(phase);
  }
  pose(0);
  return pose;
}
