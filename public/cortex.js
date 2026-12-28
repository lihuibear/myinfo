// A perspective camera shared by the surface mesh, neurons, synapses and labels.
// All positions are in model space. Positive Z points towards the viewer.
export const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n));
export function sequence(seed) {
  return ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
}

const identity=[1,0,0,0,1,0,0,0,1];
export function rotate(matrix=identity,yaw=0,pitch=0,roll=0) {
  const m=matrix.slice();
  // World-axis increments keep the trackball free at the poles.
  for(const [a,b,angle] of [[0,6,yaw],[3,6,pitch],[0,3,-roll]]) {
    const c=Math.cos(angle),s=Math.sin(angle);
    for(let j=0;j<3;j++) {
      const x=m[a+j],y=m[b+j];
      m[a+j]=x*c+y*s;
      m[b+j]=y*c-x*s;
    }
  }
  return m;
}

export const initialRotation=()=>rotate(identity,.14,.255,-.03);
export const origin={x:0,y:0,z:0};
export const distance=420;

export function camera(width,height,rotation,pivot,scale,panX=0,panY=0) {
  const m=rotation;
  const cx=width/2+panX,cy=height/2+panY;
  const ox=-pivot.x,oy=-pivot.y,oz=-pivot.z;
  function project(point) {
    const x=point.x+ox,y=point.y+oy,z=point.z+oz;
    const depth=m[6]*x+m[7]*y+m[8]*z;
    const magnification=scale/(1-depth/distance);
    return {x:cx+(m[0]*x+m[1]*y+m[2]*z)*magnification,
      y:cy+(m[3]*x+m[4]*y+m[5]*z)*magnification,z:depth,k:magnification};
  }
  return {project,width,height,cx,cy,scale,m,ox,oy,oz};
}

export function unpackAtlas(buffer) {
  const data=new DataView(buffer);
  let off=0;
  function mesh() {
    const n=data.getUint32(off,true), count=data.getUint32(off+4,true);
    off+=8;
    const attributes=new Float32Array(n*7);
    for(let i=0;i<attributes.length;i+=7) {
      attributes[i]=data.getInt16(off,true)/300;
      attributes[i+1]=data.getInt16(off+2,true)/300;
      attributes[i+2]=data.getInt16(off+4,true)/300;
      attributes[i+3]=data.getInt8(off+6)/126;
      attributes[i+4]=data.getInt8(off+7)/126;
      attributes[i+5]=data.getInt8(off+8)/126;
      attributes[i+6]=data.getUint8(off+9)/255;
      off+=10;
    }
    const indices=new Uint32Array(buffer,off,count);
    off+=count*4;
    return {attributes,indices,n,projected:new Float32Array(n*6)};
  }
  return {detail:mesh(),fast:mesh()};
}

let loading;
export function loadAtlas() {
  if(!loading) loading=fetch("/brain.bin",{cache:"force-cache"}).then(response=>{
    if(!response.ok) throw Error("本地三维模型加载失败");
    return response.arrayBuffer();
  }).then(unpackAtlas).catch(error=>{loading=null;throw error;});
  return loading;
}

// Project a triangle mesh with per-vertex exposure, rim and directional light.
// A local software depth buffer also works in embedded browsers without WebGL.
function vertices(model,eye,ratio) {
  const {m,ox,oy,oz,scale,cx,cy}=eye;
  const a=model.attributes, v=model.projected;
  for(let i=0,j=0;i<a.length;i+=7,j+=6) {
    const x=a[i]+ox,y=a[i+1]+oy,z=a[i+2]+oz;
    const ex=m[0]*x+m[1]*y+m[2]*z,ey=m[3]*x+m[4]*y+m[5]*z,ez=m[6]*x+m[7]*y+m[8]*z;
    const k=scale/(1-ez/distance);
    v[j]=(cx+ex*k)*ratio;
    v[j+1]=(cy+ey*k)*ratio;
    v[j+2]=ez;
    const nx=a[i+3],ny=a[i+4],nz=a[i+5], exposure=a[i+6];
    const vx=m[0]*nx+m[1]*ny+m[2]*nz, vy=m[3]*nx+m[4]*ny+m[5]*nz;
    const vz=m[6]*nx+m[7]*ny+m[8]*nz;
    const face=Math.min(1,Math.abs(vz-(ex*vx+ey*vy)/(distance-ez)));
    const rim=(1-face)**2;
    const key=Math.max(0,-.35*vx-.75*vy+.54*vz);
    const azure=clamp(.47+a[i]*.004+a[i+1]*.004-a[i+2]*.001,0,1);
    const strength=(.08+.92*exposure)*(.14+.32*key+.83*rim+.1*exposure);
    const glint=key**12*exposure;
    v[j+3]=3+strength*(20+azure*44)+glint*22;
    v[j+4]=10+strength*(208-azure*98)+glint*28;
    v[j+5]=25+strength*(161+azure*85)+glint*40;
  }
}

// Front surface visibility and interpolated colours are recomputed after every
// camera change. No pre-rendered image or screen-space warp is involved.
export function raster(model,width,height,depth,pixels,fine) {
  const faces=model.indices,v=model.projected;
  depth.fill(-Infinity);
  pixels.fill(0);
  for(let t=0;t<faces.length;t+=3) {
    const a=faces[t]*6,b=faces[t+1]*6,c=faces[t+2]*6;
    const x=v[a],y=v[a+1],x1=v[b],y1=v[b+1],x2=v[c],y2=v[c+1];
    const l=Math.max(0,Math.ceil(Math.min(x,x1,x2))),r=Math.min(width-1,Math.floor(Math.max(x,x1,x2)));
    const top=Math.max(0,Math.ceil(Math.min(y,y1,y2))),bottom=Math.min(height-1,Math.floor(Math.max(y,y1,y2)));
    if(l>r || top>bottom) continue;
    const ax=x1-x,ay=y1-y,bx=x2-x,by=y2-y;
    const area=ax*by-ay*bx;
    if(Math.abs(area)<.002) continue;
    const du=by/area,dv=-ay/area,uu=-bx/area,vv=ax/area;
    const density=fine?Math.min(.1,.57/Math.sqrt(Math.abs(area))):0;
    for(let row=top;row<=bottom;row++) {
      let u=du*(l-x)+uu*(row-y),q=dv*(l-x)+vv*(row-y);
      for(let col=l,p=row*width+l;col<=r;col++,p++,u+=du,q+=dv) {
        const w=1-u-q;
        if(u<0||q<0||w<0)continue;
        const z=w*v[a+2]+u*v[b+2]+q*v[c+2];
        if(z<depth[p])continue;
        depth[p]=z;
        const wire=Math.min(u,q,w)<density?1.18:1;
        const k=p*4;
        pixels[k]=(w*v[a+3]+u*v[b+3]+q*v[c+3])*wire;
        pixels[k+1]=(w*v[a+4]+u*v[b+4]+q*v[c+4])*wire;
        pixels[k+2]=(w*v[a+5]+u*v[b+5]+q*v[c+5])*wire;
        pixels[k+3]=255;
      }
    }
  }
  if(!fine)return;
  // Pinpricks follow the actual cortex, so they turn with it.
  for(let j=0;j<v.length;j+=6) {
    const x=Math.round(v[j]),y=Math.round(v[j+1]);
    if(x<1||y<1||x>=width-1||y>=height-1)continue;
    const p=x+width*y;
    if(depth[p]-v[j+2]>1.8 || depth[p]===-Infinity)continue;
    const gain=(.3+.7*model.attributes[j/6*7+6])*((j*7919%107)<12?105:28);
    pixels[p*4]+=gain*.7;
    pixels[p*4+1]+=gain;
    pixels[p*4+2]+=gain;
  }
}

function softwareSurface(canvas) {
  const ctx=canvas.getContext("2d");
  let frame,depth;
  return (atlas,eye,moving)=>{
    const ratio=moving ? .86 : Math.min(2,Math.max(1.5,devicePixelRatio),Math.sqrt(3600000/(eye.width*eye.height)));
    const w=Math.round(eye.width*ratio),h=Math.round(eye.height*ratio);
    if(canvas.width!==w||canvas.height!==h||!frame) {
      canvas.width=w;
      canvas.height=h;
      frame=ctx.createImageData(w,h);
      depth=new Float32Array(w*h);
    }
    const model=moving?atlas.fast:atlas.detail;
    vertices(model,eye,ratio);
    raster(model,w,h,depth,frame.data,!moving);
    ctx.putImageData(frame,0,0);
  };
}

// Use the same projected vertices on GPU and CPU so picking never depends on
// WebGL availability. Only the triangle rasterization and depth test differ.
function gpuSurface(canvas,gl) {
  const program=gl.createProgram();
  function attach(kind,source) {
    const shader=gl.createShader(kind);
    gl.shaderSource(shader,source);
    gl.compileShader(shader);
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program,shader);
    gl.deleteShader(shader);
  }
  attach(gl.VERTEX_SHADER,`#version 300 es
    layout(location=0) in vec3 screen;
    layout(location=1) in vec3 color;
    uniform vec2 viewport;
    uniform float accent;
    out vec3 rgb;
    void main(){
      gl_Position=vec4(screen.xy/viewport*vec2(2.,-2.)+vec2(-1.,1.),-screen.z/220.-accent*.004,1.);
      gl_PointSize=1.35;
      rgb=color/255.;
      if(accent>0.) rgb=vec3(.36,.78,.95)*(.09+.35*step(.92,fract(float(gl_VertexID)*.358)))*accent;
    }`);
  attach(gl.FRAGMENT_SHADER,`#version 300 es
    precision mediump float;
    in vec3 rgb;
    out vec4 fragColor;
    void main(){fragColor=vec4(rgb,1.);}`);
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
  const viewport=gl.getUniformLocation(program,"viewport");
  const accent=gl.getUniformLocation(program,"accent");
  const buffer=gl.createBuffer(),faces=gl.createBuffer(),edges=gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,faces);
  for(const index of [0,1]) {
    gl.enableVertexAttribArray(index);
    gl.vertexAttribPointer(index,3,gl.FLOAT,false,24,index*12);
  }
  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST);
  gl.blendFunc(gl.ONE,gl.ONE);
  let current,uploadedEdges=false;
  function render(atlas,eye,moving) {
    const model=moving?atlas.fast:atlas.detail;
    const ratio=Math.min(Math.max(1.45,devicePixelRatio),2,Math.sqrt(4000000/(eye.width*eye.height)));
    const w=Math.round(eye.width*ratio),h=Math.round(eye.height*ratio);
    if(canvas.width!==w||canvas.height!==h) {
      canvas.width=w;
      canvas.height=h;
    }
    gl.viewport(0,0,w,h);
    vertices(model,eye,ratio);
    gl.bufferData(gl.ARRAY_BUFFER,model.projected,gl.DYNAMIC_DRAW);
    if(model!==current) {
      if(!moving && !model.edges) {
        model.edges=new Uint32Array(model.indices.length*2/3);
        for(let i=0,j=0;i<model.indices.length;i+=3) {
          model.edges[j++]=model.indices[i];
          model.edges[j++]=model.indices[i+1];
        }
      }
      if(!moving && !uploadedEdges) {
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,edges);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,model.edges,gl.STATIC_DRAW);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,faces);
        uploadedEdges=true;
      }
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,model.indices,gl.STATIC_DRAW);
      current=model;
    }
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.uniform2f(viewport,w,h);
    gl.uniform1f(accent,0);
    gl.drawElements(gl.TRIANGLES,model.indices.length,gl.UNSIGNED_INT,0);
    if(!moving) {
      gl.enable(gl.BLEND);
      gl.depthMask(false);
      gl.uniform1f(accent,.35);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,edges);
      gl.drawElements(gl.LINES,model.edges.length,gl.UNSIGNED_INT,0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,faces);
      gl.uniform1f(accent,1);
      gl.drawArrays(gl.POINTS,0,model.n);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }
  }
  render.dispose=()=>{
    gl.deleteBuffer(buffer);
    gl.deleteBuffer(faces);
    gl.deleteBuffer(edges);
    gl.deleteProgram(program);
  };
  return render;
}

export function surface(canvas) {
  const gl=canvas.getContext("webgl2",{alpha:true,antialias:true,powerPreference:"low-power"});
  if(!gl) return softwareSurface(canvas);
  let renderer;
  try {
    renderer=gpuSurface(canvas,gl);
  } catch {
    const alt=canvas.cloneNode();
    canvas.replaceWith(alt);
    return softwareSurface(alt);
  }
  // If a GPU is reset, keep the atlas interactive using software.
  let last;
  canvas.addEventListener("webglcontextlost",()=>{
    const alt=canvas.cloneNode();
    canvas.replaceWith(alt);
    renderer=softwareSurface(alt);
    if(last) renderer(...last);
  },{once:true});
  const draw=(...args)=>{last=args;renderer(...args);};
  draw.dispose=()=>{last=null;renderer.dispose?.();};
  return draw;
}
