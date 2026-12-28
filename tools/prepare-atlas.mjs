// One-off offline conversion. See README for the exact CC0 GLB and provenance.
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";

const source=readFileSync(process.argv[2]);
if (createHash("sha256").update(source).digest("hex")!=="ce761741d866e32d7a5b7638f4cacd5ec03e2b582e72c8218aba483ac28125e8") {
  throw new Error("Expected OpenNeuro ds006128 1.0.11 brain-atlas.glb");
}
const end=20+source.readUInt32LE(12);
const gltf=JSON.parse(source.toString("utf8",20,end));

function read(index) {
  const a=gltf.accessors[index], view=gltf.bufferViews[a.bufferView];
  const Type={5125:Uint32Array,5123:Uint16Array,5126:Float32Array}[a.componentType];
  const start=source.byteOffset+end+8+view.byteOffset+(a.byteOffset||0);
  return new Type(source.buffer,start,a.count*(a.type==="VEC3"?3:1));
}

const points=[], triangles=[];
for(const name of ["unified-cortex","cerebellum","brain-stem"]) {
  const p=gltf.meshes.find(m=>m.name===name).primitives[0];
  const pos=read(p.attributes.POSITION), n=read(p.attributes.NORMAL);
  const base=points.length;
  for(let i=0;i<pos.length;i+=3) {
    // Screen conventions: right, down, towards viewer.
    points.push({x:-pos[i+2]-9,y:25-pos[i+1],z:-pos[i],nx:-n[i+2],ny:-n[i+1],nz:-n[i],sum:0,light:0});
  }
  for(const i of read(p.indices))triangles.push(i+base);
}

// Bake soft occlusion in the sulci by sampling visibility around the entire surface.
const size=256, depth=new Float32Array(size*size);
for(let i=0;i<84;i++) {
  const angle=i*2.39996323, u=Math.cos(angle),v=Math.sin(angle);
  const y=(i+.5)/42-1, r=Math.sqrt(1-y*y), x=u*r, z=v*r;
  depth.fill(-200);
  for (const p of points) {
    const dx=Math.round(128+v*p.x-u*p.z);
    const dy=Math.round(128+y*(u*p.x+v*p.z)-r*p.y);
    const d=p.x*x+p.y*y+p.z*z;
    const k=p.k=dy*size+dx;
    p.d=d;
    for(let q=k-size;q<=k+size;q+=size) {
      depth[q]=Math.max(depth[q],d);
      depth[q-1]=Math.max(depth[q-1],d);
      depth[q+1]=Math.max(depth[q+1],d);
    }
  }
  for (const p of points) {
    const light=Math.max(0,p.nx*x+p.ny*y+p.nz*z);
    p.sum+=light;
    p.light+=light*Math.exp(-Math.max(0,depth[p.k]-p.d-1.6)*.17);
  }
}

// Also pack a light mesh for continuous rotation on software-only devices.
function simplify(points,triangles) {
  const grid=new Map(), compact=[], faces=[], lookup=[];
  for(const p of points) {
    const key=Math.floor(p.x/3.4)+Math.floor(p.y/3.4)*128+Math.floor(p.z/3.4)*16384;
    if(!grid.has(key)) {
      grid.set(key,compact.length);
      compact.push({x:0,y:0,z:0,nx:0,ny:0,nz:0,sum:0,light:0});
    }
    const index=grid.get(key), center=compact[index];
    lookup.push(index);
    for(const field of ["x","y","z","nx","ny","nz"])center[field]+=p[field];
    center.sum++;
    center.light+=p.light/p.sum;
  }
  for(const p of compact) {
    const norm=Math.hypot(p.nx,p.ny,p.nz)||1;
    p.x/=p.sum;p.y/=p.sum;p.z/=p.sum;
    p.nx/=norm;p.ny/=norm;p.nz/=norm;
  }
  for(let i=0;i<triangles.length;i+=3) {
    const a=lookup[triangles[i]], b=lookup[triangles[i+1]], c=lookup[triangles[i+2]];
    if(a!==b && a!==c && b!==c)faces.push(a,b,c);
  }
  return pack(compact,faces);
}
function pack(vertices,indices) {
  const bytes=Buffer.alloc(8+vertices.length*10+indices.length*4);
  bytes.writeUInt32LE(vertices.length,0);
  bytes.writeUInt32LE(indices.length,4);
  let cursor=8;
  for (const p of vertices) {
    for(const v of [p.x,p.y,p.z]) cursor=bytes.writeInt16LE(Math.round(v*300),cursor);
    for(const v of [p.nx,p.ny,p.nz]) cursor=bytes.writeInt8(Math.round(v*126),cursor);
    cursor=bytes.writeUInt8(Math.round(255*p.light/p.sum),cursor);
  }
  for(const index of indices) cursor=bytes.writeUInt32LE(index,cursor);
  console.log(vertices.length, "vertices",indices.length/3,"triangles");
  return bytes;
}
writeFileSync(new URL("../public/brain.bin",import.meta.url),Buffer.concat([pack(points,triangles),simplify(points,triangles)]));
