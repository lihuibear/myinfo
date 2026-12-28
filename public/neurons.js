import {sequence,clamp,camera,initialRotation,origin} from "./cortex.js";

const tau=Math.PI*2;
const slots=[
  // These are layout anchors inside the model, not clinical brain regions.
  [-37,-31,18,24,16,22], [20,-32,-8,31,19,35], [52,1,6,21,17,33],
  [-57,-3,-8,13,15,26], [-19,21,24,19,11,15], [39,37,-9,17,10,19]
];

function hash(id) {
  let h=103;
  for(const ch of id) h=Math.imul(h,31)+ch.codePointAt(0);
  return h>>>0;
}

// Each record has a persistent 3D position for the lifetime of this layout.
// Sample ellipsoids in brain coordinates and maximise separation both in 3D
// and in the initial view. No record is represented by a screen-space sprite.
export function distribute(groups) {
  const view=camera(0,0,initialRotation(),origin,1);
  const hubs=groups.map((group,i)=>{
    const phi=i*2.39996323;
    const [x,y,z,rx,ry,rz]=slots[i] || [53*Math.cos(phi),-6+32*Math.sin(phi),32*Math.sin(i*1.7),12,11,16];
    return {x,y,z,rx,ry,rz,group,color:group.color,hash:hash(group.name)};
  });
  const nodes=[];
  const occupied=hubs.map(hub=>({...hub,screen:view.project(hub)}));
  for(const hub of hubs) {
    const sorted=hub.group.items.slice().sort((a,b)=>a.id.localeCompare(b.id));
    for (const item of sorted) {
      const seed=hash(item.id),rnd=sequence(seed);
      let best,score=-1;
      for(let sample=0;sample<44;sample++) {
        const a=rnd()*tau,b=rnd()*2-1,t=Math.sqrt(1-b*b),r=.4+.6*rnd();
        const p={
          x:hub.x+Math.cos(a)*r*t*hub.rx,
          y:hub.y+Math.sin(a)*r*t*hub.ry,
          z:hub.z+b*r*hub.rz
        };
        const screen=view.project(p);
        let min=Infinity;
        for(const v of occupied) {
          const flat=(v.screen.x-screen.x)**2+(v.screen.y-screen.y)**2;
          const spatial=(v.x-p.x)**2+(v.y-p.y)**2+(v.z-p.z)**2;
          min=Math.min(min,flat*.85+spatial*.15,spatial*.8);
          if(min<=score)break;
        }
        if(min>score) {score=min;best={...p,screen};}
      }
      occupied.push(best);
      nodes.push({x:best.x,y:best.y,z:best.z,hub,item,color:hub.color,seed});
    }
  }
  return {nodes,hubs};
}

export function halo(ctx,x,y,radius,color,strength) {
  const paint=ctx.createRadialGradient(x,y,0,x,y,radius);
  paint.addColorStop(0,color);
  paint.addColorStop(.28,color+"66");
  paint.addColorStop(1,color+"00");
  ctx.globalAlpha=strength;
  ctx.fillStyle=paint;
  ctx.fillRect(x-radius,y-radius,radius*2,radius*2);
}

// Grow curved dendrites with recursive side shoots in 3D. Keep geometry in
// model space so a branch can turn towards the viewer and become foreshortened.
export function arbors(node) {
  const rnd=sequence(node.seed);
  const jitter=()=>rnd()*2-1;
  const lines=[];
  function grow(start,heading,elevation,length,depth) {
    let p=start;
    const line=[p];
    let a=heading,b=elevation;
    for(let i=1;i<=8;i++) {
      a+=jitter()*.36+(heading-a)*.15;
      b+=jitter()*.29;
      const d=length*(1+rnd()*.45)/10;
      p={x:p.x+Math.cos(a)*Math.cos(b)*d,
        y:p.y+Math.sin(a)*Math.cos(b)*d,z:p.z+Math.sin(b)*d};
      line.push(p);
      if(depth && (i===3||i===6)) grow(p,a+(rnd()<.5?-1:1)*(.44+rnd()*.62),b+jitter()*.75,length*(.34+rnd()*.38),depth-1);
    }
    lines.push({line,depth});
  }
  for(let i=0;i<10;i++) grow(node,tau*(i+rnd()*.7)/10,jitter()*1.06,3+rnd()*3.5,2);
  return lines;
}

export function neuron(ctx,eye,node,p,opacity,detail,moving) {
  const k=p.k;
  const radius=clamp(k*.60,2.4,18);
  const color=node.color;
  ctx.save();
  ctx.globalCompositeOperation="lighter";
  ctx.lineCap="round";
  ctx.lineJoin="round";
  halo(ctx,p.x,p.y,radius*6,color,opacity*.31);
  if (!moving || detail>.32) {
    node.tree??=arbors(node);
    const paths=[new Path2D(),new Path2D(),new Path2D(),new Path2D()];
    for(const {line,depth} of node.tree) {
      if(depth===0 && (moving||detail<.34))continue;
      if(depth===1 && (moving||detail<.08))continue;
      const path=paths[depth];
      let last=eye.project(line[0]);
      path.moveTo(last.x,last.y);
      for(let i=1;i<line.length;i++) {
        const next=eye.project(line[i]);
        path.lineTo(next.x,next.y);
        if(depth===2 && i<=3) {
          paths[3].moveTo(last.x,last.y);
          paths[3].lineTo(next.x,next.y);
        }
        last=next;
      }
      if(!moving && detail>.6 && depth!==0) {
        ctx.fillStyle=color;
        ctx.globalAlpha=.63*opacity;
        ctx.beginPath();
        ctx.arc(last.x,last.y,Math.min(1.9,.053*k+.25),0,tau);
        ctx.fill();
      }
    }
    ctx.strokeStyle=color;
    for(const [idx,w,alpha] of [[0,.041,.47],[1,.069,.62],[2,.11,.74],[3,.26,.47]]) {
      ctx.globalAlpha=opacity*alpha;
      ctx.lineWidth=clamp(k*w,.48,4.7);
      ctx.stroke(paths[idx]);
    }
  }
  halo(ctx,p.x,p.y,radius*2.8,color,opacity*.68);
  ctx.globalCompositeOperation="source-over";
  ctx.globalAlpha=opacity;
  ctx.beginPath();
  ctx.arc(p.x,p.y,radius,0,tau);
  const body=ctx.createRadialGradient(p.x-radius*.25,p.y-radius*.25,0,p.x,p.y,radius);
  body.addColorStop(0,"#ffffff");
  body.addColorStop(.38,color);
  body.addColorStop(.84,color+"b8");
  body.addColorStop(1,"#efffff");
  ctx.fillStyle=body;
  ctx.fill();
  ctx.restore();
}

// Screen projection of a curved 3D axon. The animated pulse follows this
// projected curve exactly, even after a free rotation.
export function connection(ctx,eye,a,b,color,alpha,type) {
  const seed=(a.seed||a.hash)^(b.seed||b.hash);
  const rnd=sequence(seed);
  const bend=Math.min(21,Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)*.37);
  const control=t=>eye.project({
    x:a.x*(1-t)+b.x*t+bend*(rnd()-.5),
    y:a.y*(1-t)+b.y*t+bend*(rnd()-.5),
    z:a.z*(1-t)+b.z*t+bend*(rnd()-.5)
  });
  const p=a.at,q=b.at,c=control(.35),d=control(.69);
  ctx.save();
  const path=new Path2D();
  path.moveTo(p.x,p.y);
  path.bezierCurveTo(c.x,c.y,d.x,d.y,q.x,q.y);
  if(type==="tag")ctx.setLineDash([4,5]);
  ctx.strokeStyle=color;
  ctx.lineWidth=type==="link"?2:type==="tag"?1.25:.9;
  ctx.globalAlpha=alpha;
  ctx.stroke(path);
  if(type!=="tag" && alpha>.32) {
    ctx.lineWidth=4.4;
    ctx.globalAlpha=alpha*.17;
    ctx.stroke(path);
  }
  ctx.restore();
  return `M ${p.x},${p.y} C ${c.x},${c.y} ${d.x},${d.y} ${q.x},${q.y}`;
}
