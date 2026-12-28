import {icon} from "./icons.js";
import {h} from "./workspace.js";
import {camera,origin,distance,initialRotation,rotate,sequence,clamp,loadAtlas,surface} from "./cortex.js";
import {distribute,halo,neuron,connection} from "./neurons.js";

const colors=["#63f4d0","#ffbd68","#bc9bff","#72c7ff","#ff937b","#62e8ec"];
const tau=2*Math.PI;

// Record IDs stay distinct, including when several notes use the same title.
export function relations(items) {
  const byTitle=Map.groupBy(items,item=>item.title);
  const tags=new Map();
  const explicit=new Map(items.map(item=>[item.id,new Set()]));
  const links=[];
  for (const item of items) {
    for (const tag of item.tags) {
      if (!tags.has(tag)) tags.set(tag,new Set());
      tags.get(tag).add(item.id);
    }
    for (const match of item.notes.matchAll(/\[\[([^\]]+)\]\]/g)) {
      for(const other of byTitle.get(match[1]) || []) {
        if(item===other || explicit.get(item.id).has(other.id)) continue;
        explicit.get(item.id).add(other.id);
        explicit.get(other.id).add(item.id);
        links.push([item.id,other.id]);
      }
    }
  }
  return {links, neighbors(item) {
    const result = new Map();
    for (const tag of item.tags) {
      for(const id of tags.get(tag)) if(id!==item.id) result.set(id,"tag");
    }
    for(const id of explicit.get(item.id)) result.set(id,"link");
    return result;
  }};
}

export function categories(items, groups) {
  const members=Map.groupBy(items,item=>item.category);
  const ordered=groups.slice().sort((a,b)=>Number(b.name==="个人档案")-Number(a.name==="个人档案"));
  return ordered.map((group,index)=>({
    ...group,index,color:colors[index%colors.length],items:members.get(group.name)
  }));
}


function canvasContext(canvas,w,h) {
  const ratio=Math.min(devicePixelRatio,2);
  if(canvas.width!==Math.round(w*ratio)||canvas.height!==Math.round(h*ratio)) {
    canvas.width=Math.round(w*ratio);
    canvas.height=Math.round(h*ratio);
  }
  const ctx=canvas.getContext("2d");
  ctx.setTransform(ratio,0,0,ratio,0,0);
  ctx.clearRect(0,0,w,h);
  return ctx;
}

export function fitScale(width,height) {
  return width<700
    ? Math.min((width-16)/184,(height-204)/155)
    : Math.min((width-315)/180,(height-26)/153);
}

// Fit a bounding sphere, leaving room for the inspector and the nearest depth.
export function frameRelations(points,width,height,scale) {
  const pivot={};
  for(const axis of ["x","y","z"]) {
    let min=Infinity,max=-Infinity;
    for(const point of points) {min=Math.min(min,point[axis]);max=Math.max(max,point[axis]);}
    pivot[axis]=(min+max)/2;
  }
  let radius=1;
  for(const p of points)radius=Math.max(radius,Math.hypot(p.x-pivot.x,p.y-pivot.y,p.z-pivot.z));
  const available=width<700 ? Math.min(width-45,height*.49) : Math.min(width*.59,height-64);
  return {pivot,zoom:clamp(available*(1-radius/distance)/(2*radius*scale),.55,6)};
}

// Labels are positioned outside the projected brain and sorted as it turns.
export function groupLabels(hubs,w,h) {
  const mobile=w<700;
  const shown=hubs.slice(0,6);
  const sortBy=key=>(a,b)=>a.at[key]-b.at[key];
  shown.sort(sortBy(mobile?"y":"x"));
  const half=Math.ceil(shown.length/2);
  const labels=[];
  for(const [side,set] of [shown.slice(0,half),shown.slice(half)].entries()) {
    set.sort(sortBy(mobile?"x":"y"));
    set.forEach((hub,i)=>{
      const t=(i+.5)/set.length;
      if(mobile) {
        const x=w*t,y=side?h-48:48;
        labels.push({hub,x,y,ex:x,ey:y+(side?-41:41),width:w/set.length-6});
      } else {
        const width=clamp(w*.14,143,173);
        const margin=clamp(w*.023,13,53);
        const x=side?w-margin-width*.5:margin+width*.5, y=h*(.09+.82*t);
        labels.push({hub,x,y,ex:x+(side?-1:1)*(width*.5+3),ey:y,width});
      }
    });
  }
  return labels;
}
function backdrop(canvas,w,h) {
  const ctx=canvasContext(canvas,w,h);
  const rnd=sequence(917);
  ctx.save();
  ctx.globalCompositeOperation="lighter";
  for(let i=0;i<w*h/790;i++) {
    const x=rnd()*w,y=rnd()*h;
    const r=rnd()**5;
    ctx.globalAlpha=.08+rnd()*.3;
    ctx.fillStyle=i%3?"#77cbed":"#79f8dc";
    ctx.beginPath();
    ctx.arc(x,y,.3+r,0,tau);
    ctx.fill();
    if(r>.8) halo(ctx,x,y,6+r*5,"#22c8f8",.11);
  }
  ctx.restore();
}

function layoutHTML(preview) {
  const tool=(name,title,svg)=>`<button type="button" data-tool="${name}" aria-label="${title}" title="${title}">${svg}</button>`;
  return `<section class="atlas" aria-label="记忆网络">
    <canvas class="net-dust" aria-hidden="true"></canvas>
    <div class="net-stage">

      <div class="net-world">
        <canvas class="net-surface" aria-hidden="true"></canvas>
        <div class="net-flow" aria-hidden="true"></div>
        <canvas class="net-light" aria-hidden="true"></canvas>
        <div class="net-nodes"></div>
      </div>
    </div>
    <header class="net-head">
      <div class="net-location"></div>
      ${preview ? '<button class="net-return" data-action="leave-preview">退出示例</button>' : '<span class="net-help"></span>'}
    </header>
    <aside class="net-inspector" aria-label="记忆关联" hidden></aside>
    <div class="net-message" role="status" hidden></div>
    <footer class="net-controls">
      <div class="net-legend">
        <button data-tool="find">${icon("layers",17)}分类索引 ${icon("down",13)}</button>
        <span><i class="legend-dot"></i>记忆</span>
        <span><i class="legend-link"></i>双向链接</span>
        <span><i class="legend-tag"></i>共同标签</span>
      </div>
      <div class="net-zoom">
        ${tool("rotate","自动旋转",icon("orbit",19))}
        ${tool("pause","暂停脉冲",icon("pulse",18))}
        <i></i>
        ${tool("out","缩小","−")}<output>100%</output>${tool("in","放大","+")}
        ${tool("reset","重置视角",icon("scan",18))}
        <i></i>
        ${tool("expand","专注模式",icon("expand",17))}
      </div>
    </footer>
    <div class="net-index" hidden>
      <div class="net-input">${icon("search",18)}<input type="search" placeholder="搜索分类或记忆" aria-label="搜索分类或记忆" autocomplete="off">
        ${tool("dismiss","关闭索引",icon("close",17))}</div>
      <div class="net-results"></div>
    </div>
  </section>`;
}

export function mountNetwork(main,items,groups,{preview,empty,matches,state}) {
  main.innerHTML=layoutHTML(preview);
  const root=main.querySelector(".atlas");
  const get=selector=>root.querySelector(selector);
  const stage=get(".net-stage");
  const world=get(".net-world");
  const nodes=get(".net-nodes");
  const flow=get(".net-flow");
  const panel=get(".net-inspector");
  const index=get(".net-index");
  const query=get(".net-input input");
  const counter=get(".net-zoom output");
  const all=categories(items,groups);
  const graph=relations(items);
  const byId=new Map(items.map(item=>[item.id,item]));

  const stop=new AbortController();
  const reduced=matchMedia("(prefers-reduced-motion: reduce)");
  let paused=state?.paused ?? reduced.matches;


  const {nodes:cells,hubs}=distribute(all);
  const cellById=new Map(cells.map(c=>[c.item.id,c]));
  const cortex=surface(get(".net-surface"));
  let model,width=0,height=0,eye,baseScale,pendingCell;
  let rotation=state?.rotation||initialRotation(),zoom=state?.zoom||1;
  let focus=hubs.find(h=>h.group.name===state?.category);
  let selected=cellById.get(state?.selected);
  let pivot=selected||focus||origin,panX=state?.panX||0,panY=state?.panY||0;
  let hover=null,history=state?.history||[],lastFocus,frameId=0,settle=0;
  let orbit=false,lastTick=0,dragging=false;
  const pointers=new Map();
  const fine=()=>clamp((zoom-1.04)/1.55,0,1);
  const tool=action=>get('[data-tool="'+action+'"]');
  const signal=stop.signal;

  function place(el,x,y) {
    el.style.left=x+"px";
    el.style.top=y+"px";
  }
  function button(cls,text,color) {
    const el=document.createElement("button");
    el.type="button";
    el.className=cls;
    el.setAttribute("aria-label",text);
    el.style.setProperty("--tone",color);
    nodes.append(el);
    return el;
  }
  for(const hub of hubs.slice(0,6)) {
    const {group}=hub;
    const label=hub.label=button("net-group",group.name+" · "+group.count+" 条记忆",group.color);
    label.dataset.cluster=group.index;
    const anchor=hub.anchor=button("net-anchor","放大"+group.name,group.color);
    anchor.dataset.hub=group.index;
    anchor.tabIndex=-1;
    label.innerHTML=`<i>${icon(group.icon,20)}</i><span><strong>${h(group.name)}</strong><small>${group.count} 条记忆</small></span>`;
  }
  for (const cell of cells) {
    const el=cell.el=button("net-cell",cell.item.title,cell.color);
    el.dataset.record=cell.item.id;
    el.title=cell.item.title;
    el.innerHTML=`<span hidden>${h(cell.item.title)}</span>`;
    cell.label=el.firstElementChild;
  }

  function heading() {
    const back=`<button class="net-return" data-tool="back">${icon("arrow",16)}返回</button>${icon("chevron",14)}`;
    get(".net-location").innerHTML=focus
      ? `${back}<h1>${h(focus.group.name)}</h1><span>${focus.group.count} 条记忆</span>`
      : `<h1>3D 记忆网络</h1><span>${items.length} 条记忆 <b>·</b> ${groups.length} 个分类</span>`;
    if(!preview) get(".net-help").textContent="拖动旋转 · 滚轮缩放 · 右键平移";
    for (const link of document.querySelectorAll("#rail .category")) {
      link.classList.toggle("net-selected",link.dataset.category===focus?.group.name);
    }
    root.classList.toggle("inspecting",Boolean(selected));
    panel.hidden=!selected;
    if(!selected) {panel.replaceChildren();return;}
    const {item,color}=selected;
    const links=graph.neighbors(item);
    const row=(other,why)=>`<button data-find="${h(other.id)}"><span>${h(other.title)}
      <small>${h(why)}</small></span>${icon("chevron",14)}</button>`;
    const connected=[...links.entries()].sort((a,b)=>a[1].localeCompare(b[1])).map(([id,kind])=>{
      const other=byId.get(id);
      const reason=kind==="link"?"双向链接":"共同标签 · "+other.tags.filter(tag=>item.tags.includes(tag)).join("、");
      return row(other,reason);
    });
    panel.style.setProperty("--tone",color);
    panel.innerHTML=`<div class="inspector-head"><span>${icon("pulse",17)} 记忆神经元</span>
        <button data-tool="back" aria-label="关闭关联面板">${icon("close",19)}</button></div>
      <h2>${h(item.title)}</h2>
      <div class="net-view-actions"><button class="net-open" data-action="view" data-id="${h(item.id)}">查看资料 ${icon("arrow",15)}</button>
        ${links.size?'<button class="net-open" data-tool="connections">'+icon("scan",15)+'看全关联</button>':""}</div>
      <h3>关联记忆 · ${links.size}</h3>
      <div class="net-neighbors">${connected.join("")||'<p>暂无关联。可以在资料里添加共同标签，或在备注中写入 [[资料标题]]。</p>'}</div>`;
    panel.scrollTop=0;
  }

  // Buttons remain real DOM controls for keyboard navigation. Determine label
  // placement after each projection, with selected nodes taking priority.
  function names(ordered,active,related,moving) {
    const boxes=[];
    const show=zoom>=1.38 || focus;
    const small=width<700;
    const maxWidth=small?122:168;
    const over=(a,b)=>a.x<b.r+3 && a.r>b.x-3 && a.y<b.b+3 && a.b>b.y-3;
    const priority=c=>c===active?4:related.has(c.item.id)?3:c.hub===focus?2:1;
    const ranked=ordered.slice().reverse().sort((a,b)=>priority(b)-priority(a));
    for(const c of ranked) {
      const {x,y,k}=c.at;
      const activeCell=c===active;
      const el=c.el;
      const label=c.label;
      const size=clamp(1.2*k+11,small?18:15,39);
      el.style.zIndex=String(Math.round(c.at.z+210)+(activeCell?500:0));
      el.style.width=el.style.height=size+"px";
      el.classList.toggle("cell-active",activeCell);
      el.classList.toggle("cell-linked",related.has(c.item.id));
      place(el,x,y);
      el.tabIndex=show?0:-1;
      const eligible=activeCell || (show && (active ? related.has(c.item.id) : !focus || focus===c.hub));
      if(!eligible || (moving && !activeCell && (dragging || cells.length>100))) {
        label.hidden=true;continue;
      }
      const w=Math.min(maxWidth,Math.max(42,26+Array.from(c.item.title).length*13)),hgt=26;
      const offset=size*.5+4;
      let found;
      for(const [dx,dy] of [[-w*.5,offset],[-w*.5,-offset-hgt],[offset,-hgt*.5],[-w-offset,-hgt*.5]]) {
        const box={x:x+dx,y:y+dy,r:x+dx+w,b:y+dy+hgt};
        if(box.x<3||box.r>width-3||box.y<1||box.b>height-1)continue;
        if(boxes.some(other=>over(box,other)))continue;
        if(!activeCell && ranked.some(n=>n!==c && n.at.x>box.x-6 && n.at.x<box.r+6 && n.at.y>box.y-6 && n.at.y<box.b+6))continue;
        found=box;
        break;
      }
      if(!found && activeCell) {
        const left=clamp(x-w*.5,3,width-w-3),top=y<height*.5?y+offset:y-hgt-offset;
        found={x:left,y:top,r:left+w,b:top+hgt};
      }
      label.hidden=!found;
      if(found) {
        boxes.push(found);
        label.style.width=w+"px";
        place(label,found.x-x+size*.5,found.y-y+size*.5);
      }
    }
  }

  function callouts(ctx,active) {
    const show=zoom<=1.27 && !focus && !active;
    for (const hub of hubs) if(hub.label) hub.anchor.hidden=hub.label.hidden=!show;
    if(!show)return;
    for(const {hub,x,y,ex,ey,width:w} of groupLabels(hubs,width,height)) {
      const p=hub.at;
      place(hub.anchor,p.x,p.y);
      place(hub.label,x,y);
      hub.label.style.width=w+"px";
      ctx.save();
      ctx.globalAlpha=.8;
      ctx.strokeStyle=ctx.fillStyle=hub.color;
      ctx.lineWidth=.95;
      ctx.beginPath();
      ctx.moveTo(ex,ey);
      if(width<700) ctx.lineTo(ex,ey+(p.y-ey)*.25);
      else ctx.lineTo(ex+(p.x-ex)*.29,ey);
      ctx.lineTo(p.x,p.y);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(ex,ey,2,0,tau);
      ctx.fill();
      ctx.restore();
    }
  }

  function signals(ctx,active,related,moving) {
    const detail=fine();
    const paths=[];
    const pulse=(path,color)=>{
      if(!moving && !paused && paths.length<40)paths.push({path,color});
    };
    for(const c of cells) {
      if(!c.onScreen && !c.hub.onScreen)continue;
      const strength=active ? .07 : focus && c.hub!==focus ? .04 : .58-.41*detail;
      const line=connection(ctx,eye,c.hub,c,c.color,strength,"tree");
      if(strength>.32)pulse(line,c.color);
    }
    function drawLink(a,b,kind,opacity) {
      const color=kind==="tag" ? "#87e7fa" : "#ffcf70";
      const path=connection(ctx,eye,a,b,color,opacity,kind);
      if(opacity>.55)pulse(path,color);
    }
    if(active) {
      for(const [id,kind] of related)drawLink(active,cellById.get(id),kind,.95);
    } else {
      for(const [a,b] of graph.links)drawLink(cellById.get(a),cellById.get(b),"link",.9);
      if(detail>0) {
        // Dense tags show a quiet preview. Selection always renders every tie.
        let count=0;
        for(const cell of cells) {
          if(!cell.onScreen || count>=150 || (focus && cell.hub!==focus))continue;
          for(const [id,kind] of graph.neighbors(cell.item)) {
            const other=cellById.get(id);
            if(kind!=="tag" || !other.onScreen || (id<=cell.item.id && (!focus || other.hub===focus)))continue;
            drawLink(cell,cellById.get(id),kind,.12+.32*detail);
            if(++count>=150)break;
          }
        }
      }
    }
    flow.hidden=moving||paused;
    if(!moving && !paused) {
      while(flow.childElementCount>paths.length)flow.lastChild.remove();
      paths.forEach(({path,color},i)=>{
        let impulse=flow.children[i];
        if(!impulse) {
          impulse=document.createElement("i");
          impulse.style.animationDuration=(4.2+i%5)+"s";
          impulse.style.animationDelay=-i*2.317+"s";
          flow.append(impulse);
        }
        impulse.style.offsetPath='path("'+path+'")';
        impulse.style.color=color;
      });
    }
  }

  function layers(moving) {
    const ctx=canvasContext(get(".net-light"),width,height);
    const active=selected||hover;
    const related=active?graph.neighbors(active.item):new Map();
    const detail=fine();
    const visible=cells.filter(c=>c.onScreen).sort((a,b)=>a.at.z-b.at.z);
    signals(ctx,active,related,moving);
    if(!active && !focus && zoom<=1.27) {
      for(const hub of hubs) {
        if(!hub.onScreen || (focus && focus!==hub))continue;
        const {x,y}=hub.at;
        const radius=clamp(baseScale*3,7,15);
        ctx.save();
        ctx.globalCompositeOperation="lighter";
        halo(ctx,x,y,radius*3.9,hub.color,.48);
        ctx.strokeStyle=hub.color;
        ctx.globalAlpha=.94;
        ctx.lineWidth=1.1;
        ctx.beginPath();ctx.arc(x,y,radius,0,tau);ctx.stroke();
        ctx.globalAlpha=.43;
        ctx.beginPath();ctx.arc(x,y,radius+4,0,tau);ctx.stroke();
        ctx.fillStyle=hub.color;
        ctx.globalAlpha=1;
        ctx.beginPath();ctx.arc(x,y,radius*.4,0,tau);ctx.fill();
        ctx.restore();
      }
    }
    for(const c of visible) {
      const depth=clamp(.83+c.at.z*.006,.48,1);
      const opacity=active ? (c===active||related.has(c.item.id)?1:.2)
        : focus && c.hub!==focus ? .25 : depth;
      neuron(ctx,eye,c,c.at,opacity,detail,moving || visible.length>160);
    }
    names(visible,active,related,moving);
    callouts(ctx,active);
  }

  function draw(moving=false) {
    if(!width||!height||signal.aborted||!cells.length)return;
    const slide=selected ? width<700?0:-Math.min(width*.16,170) : 0;
    const lift=selected && width<700?-height*.21:0;
    eye=camera(width,height,rotation,pivot,zoom*baseScale,panX+slide,panY+lift);
    if(model) cortex(model,eye,moving);
    world.style.setProperty("--surface-alpha",String(selected ? .14 : .98-.87*fine()));
    for (const obj of [...hubs,...cells]) {
      const p=obj.at=eye.project(obj);
      obj.onScreen=p.x>=-8 && p.x<=width+8 && p.y>=-8 && p.y<=height+8;
      if(obj.el)obj.el.hidden=!obj.onScreen;
    }
    layers(moving);
    counter.value=Math.round(zoom*100)+"%";
    tool("in").disabled=zoom>=10;
    tool("out").disabled=zoom<=.55;
  }

  function results() {
    const key=query.value.trim().toLocaleLowerCase();
    const filtered=all.filter(group=>group.name.toLowerCase().includes(key.toLowerCase()));
    const found=items.filter(item=>matches(item,key));
    if(key) {
      const score=item=>{
        const title=item.title.toLocaleLowerCase();
        return title===key ? 0 : title.includes(key) ? 1 : 2;
      };
      found.sort((a,b)=>score(a)-score(b));
    }
    get(".net-results").innerHTML=(filtered.length ? `<h2>分类 · ${filtered.length}</h2>` : "")+
      filtered.map(group=>`<button data-index-group="${group.index}">${icon(group.icon,16)}
        <span>${h(group.name)}</span><small>${group.count}</small></button>`).join("")+
      (found.length ? `<h2>记忆 · ${found.length}</h2>` : "")+
      found.map(item=>`<button data-find="${h(item.id)}">${icon("pin",15)}
        <span>${h(item.title)}</span><small>${h(item.category)}</small></button>`).join("")+
      (!filtered.length && !found.length?'<p>没有找到相关记忆</p>':"");
    get(".net-results").scrollTop=0;
  }

  function showIndex() {
    hover=null;
    if(eye)layers(false);
    lastFocus=document.activeElement;
    index.hidden=false;
    query.value="";
    results();
    query.focus();
  }

  function hideIndex() {
    if(index.hidden) return;
    index.hidden=true;
    query.value="";
    get(".net-results").replaceChildren();
    lastFocus?.focus({preventScroll:true});
  }

  function motion() {
    root.classList.toggle("net-paused",paused);
    const button=get('[data-tool="pause"]');
    button.setAttribute("aria-pressed",String(!paused));
    button.setAttribute("aria-label",button.title=paused?"播放脉冲":"暂停脉冲");
  }
  motion();

  function expand() {
    const expanded=document.body.classList.toggle("net-zen");
    const button=get('[data-tool="expand"]');
    button.innerHTML=icon(expanded?"shrink":"expand",17);
    button.setAttribute("aria-label",button.title=expanded?"退出专注模式":"专注模式");
  }



  let animation=null;
  function setOrbit(active) {
    orbit=active;
    tool("rotate").setAttribute("aria-pressed",String(active));
    tool("rotate").title=active?"停止旋转":"自动旋转";
    tool("rotate").setAttribute("aria-label",tool("rotate").title);
    lastTick=0;
    if(active) {hover=null;request();}
  }
  function request() {
    if(frameId || signal.aborted)return;
    frameId=requestAnimationFrame(t=>{
      frameId=0;
      if(orbit) {
        const dt=lastTick?Math.min(48,t-lastTick):0;
        rotation=rotate(rotation,.00024*dt,0);
        lastTick=t;
      }
      if(animation) {
        const {from,to,time}=animation;
        const f=clamp((t-time)/480,0,1);
        const eased=f*f*(3-2*f);
        const mix=(a,b)=>a+(b-a)*eased;
        zoom=mix(from.zoom,to.zoom);
        panX=mix(from.panX,to.panX);
        panY=mix(from.panY,to.panY);
        pivot={x:mix(from.pivot.x,to.pivot.x),y:mix(from.pivot.y,to.pivot.y),z:mix(from.pivot.z,to.pivot.z)};
        if(f===1)animation=null;
      }
      draw(true);
      if(orbit || animation)request();
      else {
        clearTimeout(settle);
        settle=setTimeout(()=>draw(),110);
      }
    });
  }
  function stopMotion() {
    animation=null;
    if(orbit)setOrbit(false);
    hover=null;
    clearTimeout(settle);
  }
  function capture() {
    const {x,y,z}=pivot;
    return {category:focus?.group.name,selected:selected?.item.id,rotation,zoom,panX,panY,pivot:{x,y,z}};
  }
  function choose(hub,cell=null) {
    hideIndex();
    stopMotion();
    if(!hub) {reset();return;}
    history.push(capture());
    if(history.length>36)history.shift();
    const from=capture();
    selected=cell;
    focus=hub;
    const target=cell||hub;
    const fit=Math.min(width/(hub.rx*2.75),height/(hub.ry*3.4));
    const amount=cell?clamp(14/baseScale,2.9,6.2):clamp(fit/baseScale,2.1,4.8);
    const to={pivot:target,zoom:amount,panX:0,panY:0};
    heading();
    if(reduced.matches) {
      pivot=target;zoom=amount;panX=panY=0;
      draw();
    } else {
      animation={from,to,time:performance.now()};
      request();
    }
  }
  function overviewLinks() {
    if(!selected)return;
    stopMotion();
    const points=[selected,...Array.from(graph.neighbors(selected.item).keys(),id=>cellById.get(id))];
    const {pivot:center,zoom:amount}=frameRelations(points,width,height,baseScale);
    if(reduced.matches) {
      pivot=center;zoom=amount;panX=panY=0;draw();
    } else {
      animation={from:capture(),to:{pivot:center,zoom:amount,panX:0,panY:0},time:performance.now()};
      request();
    }
  }
  function reset() {
    stopMotion();
    hideIndex();
    panX=panY=0;
    pivot=origin;
    zoom=1;
    focus=selected=null;
    history=[];
    rotation=initialRotation();
    heading();draw();
  }
  function back() {
    const frame=history.pop();
    if(!frame) {reset();return;}
    stopMotion();
    focus=hubs.find(h=>h.group.name===frame.category);
    selected=cellById.get(frame.selected);
    ({rotation,zoom,panX,panY,pivot}=frame);
    heading();draw();
  }

  function magnify(factor,x=width/2,y=height/2) {
    stopMotion();
    const next=clamp(zoom*factor,.55,10);
    const sx=x-(eye?.cx??width/2),sy=y-(eye?.cy??height/2);
    panX+=sx*(1-next/zoom);
    panY+=sy*(1-next/zoom);
    zoom=next;
    request();
  }
  function highlight(element) {
    if(orbit||animation||dragging||!eye||selected)return;
    const cell=cellById.get(element?.dataset.record);
    if(hover===cell)return;
    hover=cell;
    layers(false);
  }
  nodes.onpointerover=e=>{
    if(e.pointerType==="mouse")highlight(e.target.closest("[data-record]"));
  };
  nodes.onpointerout=e=>{
    if(e.pointerType==="mouse" && !e.target.closest("[data-record]")?.contains(e.relatedTarget))highlight(null);
  };
  nodes.onfocusin=e=>{if(e.target.matches(":focus-visible"))highlight(e.target);};
  nodes.onfocusout=()=>highlight(null);

  let suppressClick=false;
  root.addEventListener("click",event=>{
    if(suppressClick && stage.contains(event.target) && event.detail) {
      event.preventDefault();event.stopPropagation();return;
    }
    const button=event.target.closest("button");
    if(!button)return;
    const {cluster,indexGroup,hub,find,record,tool:action}=button.dataset;
    if(cluster!==undefined||indexGroup!==undefined||hub!==undefined) choose(hubs[Number(cluster??indexGroup??hub)]);
    if(find || record) {
      const cell=cellById.get(find||record);
      if(cell) choose(cell.hub,cell);
    }
    if(action==="reset")reset();
    if(action==="connections")overviewLinks();
    if(action==="in" || action==="out")magnify(action==="in"?1.3:1/1.3);
    if(action==="back")back();
    if(action==="pause") {paused=!paused;motion();if(eye)layers(false);}
    if(action==="rotate") {animation=null;setOrbit(!orbit);if(!orbit)draw();}
    if(action==="expand")expand();
    if(action==="find")index.hidden?showIndex():hideIndex();
    if(action==="dismiss")hideIndex();
  });

  query.oninput=results;
  index.onkeydown=event=>{
    const buttons=[...index.querySelectorAll(".net-results button")];
    if(event.key==="Enter" && event.target===query) {
      event.preventDefault();
      buttons[0]?.click();
    }
    if(["ArrowUp","ArrowDown"].includes(event.key)) {
      event.preventDefault();
      const i=buttons.indexOf(document.activeElement)+(event.key==="ArrowDown"?1:-1);
      (i<0?query:buttons[i])?.focus();
    }
  };
  document.addEventListener("pointerdown",event=>{
    if(!index.hidden && !index.contains(event.target) && !event.target.closest('[data-tool="find"]'))hideIndex();
  },{signal});
  document.addEventListener("keydown",event=>{
    if(document.querySelector("dialog[open],#theme-menu:popover-open") || document.body.classList.contains("menu-open"))return;
    if(event.key==="Escape") {
      if(!index.hidden)hideIndex();
      else if(focus)back();
      else if(document.body.classList.contains("net-zen"))expand();
      else reset();
    }
    if((event.ctrlKey||event.metaKey) && event.key.toLowerCase()==="k") {
      event.preventDefault();showIndex();
    }
    if(!index.hidden||!cells.length ||event.ctrlKey||event.metaKey||event.altKey||panel.contains(event.target))return;
    if(event.key==="+"||event.key==="="||event.key==="-") {
      event.preventDefault();
      magnify(event.key==="-"?1/1.25:1.25);
    }
    const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[event.key];
    if(delta) {
      event.preventDefault();stopMotion();
      rotation=rotate(rotation,delta[0]*.135,delta[1]*.135);request();
    }
  },{capture:true,signal});

  stage.onwheel=event=>{
    if(!cells.length)return;
    event.preventDefault();
    const rect=stage.getBoundingClientRect();
    const dy=event.deltaY*(event.deltaMode===1?18:1);
    magnify(Math.exp(-clamp(dy,-240,240)*.00185),event.clientX-rect.left,event.clientY-rect.top);
  };
  stage.oncontextmenu=e=>e.preventDefault();
  stage.onpointerdown=event=>{
    if(!cells.length)return;
    stopMotion();
    if(!pointers.size)suppressClick=false;
    pointers.set(event.pointerId,{x:event.clientX,y:event.clientY,pan:event.button!==0||event.shiftKey});
    if(pointers.size===2)dragging=suppressClick=true;
  };
  stage.onpointermove=event=>{
    const point=pointers.get(event.pointerId);
    if(!point)return;
    const dx=event.clientX-point.x,dy=event.clientY-point.y;
    if(!dragging && Math.hypot(dx,dy)<4)return;
    if(!stage.hasPointerCapture(event.pointerId))stage.setPointerCapture(event.pointerId);
    dragging=suppressClick=true;
    const other=[...pointers.values()].find(p=>p!==point);
    if(other) {
      const d=Math.max(12,Math.hypot(point.x-other.x,point.y-other.y));
      const next=Math.max(12,Math.hypot(event.clientX-other.x,event.clientY-other.y));
      const rect=stage.getBoundingClientRect();
      const x=(point.x+other.x)*.5-rect.left, y=(point.y+other.y)*.5-rect.top;
      const factor=clamp(zoom*next/d,.55,10)/zoom;
      panX+=(x-width/2-panX)*(1-factor)+dx/2;
      panY+=(y-height/2-panY)*(1-factor)+dy/2;
      zoom*=factor;
    } else if(point.pan) {panX+=dx;panY+=dy;}
    else {
      const speed=Math.PI/(Math.min(width,height)*.91*Math.sqrt(Math.max(zoom,1)));
      rotation=rotate(rotation,dx*speed,dy*speed);
    }
    point.x=event.clientX;point.y=event.clientY;
    request();
  };
  function finish(event) {
    if(!pointers.delete(event.pointerId))return;
    if(!pointers.size) {
      if(dragging)request();
      dragging=false;
    }
  }
  stage.onpointerup=stage.onpointercancel=finish;
  stage.onlostpointercapture=e=>{if(e.target===stage)finish(e);};
  stage.onpointerleave=e=>{if(!stage.hasPointerCapture(e.pointerId))finish(e);};
  if(state?.pivot)pivot=state.pivot;
  heading();
  setOrbit(false);
  if(state?.zen)expand();
  if(!items.length) {
    nodes.innerHTML=empty;
    get(".net-controls").hidden=true;
  }
  function locate(id) {
    const cell=cellById.get(id);
    if(!cell)return;
    if(!baseScale) {pendingCell=cell;return;}
    choose(cell.hub,cell);
  }
  const observer=new ResizeObserver(()=>{
    if(stage.clientWidth===width && stage.clientHeight===height)return;
    width=stage.clientWidth;height=stage.clientHeight;
    if(!width||!height)return;
    baseScale=fitScale(width,height);
    backdrop(get(".net-dust"),root.clientWidth,root.clientHeight);
    if(pendingCell) {
      choose(pendingCell.hub,pendingCell);
      pendingCell=null;
    }
    draw();
  });
  observer.observe(stage);
  loadAtlas().then(value=>{
    if(signal.aborted)return;
    model=value;
    draw();
  }).catch(()=>{
    if(signal.aborted)return;
    const message=get(".net-message");
    message.hidden=false;
    message.textContent="脑模型未载入，仍可浏览记忆节点。请重启本地服务后刷新。";
  });

  return {
    find:showIndex,
    locate,
    open:name=>choose(hubs.find(h=>h.group.name===name)),
    snapshot:()=>({...capture(),history,paused,zen:document.body.classList.contains("net-zen")}),
    destroy() {
      stop.abort();
      observer.disconnect();
      cancelAnimationFrame(frameId);
      clearTimeout(settle);
      cortex.dispose?.();
      document.body.classList.remove("net-zen");
    }
  };
}
