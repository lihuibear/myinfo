import assert from "node:assert/strict";
import test from "node:test";
import {categories, fitScale, groupLabels, frameRelations, relations} from "./public/network.js";
import {distribute, arbors} from "./public/neurons.js";
import {camera, initialRotation, origin, rotate, unpackAtlas} from "./public/cortex.js";
import {readFileSync} from "node:fs";

function library(sizes) {
  const groups=sizes.map((count,index)=>({name:"分类"+index,count}));
  const items=groups.flatMap(({name,count})=>Array.from({length:count},(_,i)=>({
    id:name+"-"+i,title:name+"标题"+i,category:name,tags:[],notes:""
  })));
  return {items,groups:categories(items,groups)};
}

test("全库关联跨分类、跨旧分页，双向引用优先于共同标签",()=>{
  const {items}=library([17,11,3,2,1,1]);
  const a=items[0],b=items[18],c=items[34];
  a.notes=`[[${b.title}]] [[${b.title}]] [[${a.title}]] [[尚未创建]]`;
  b.notes=`[[${a.title}]]`;
  a.tags=b.tags=c.tags=["标签"];
  const graph=relations(items);
  assert.equal(graph.links.length,1);
  assert.equal(graph.neighbors(a).get(b.id),"link");
  assert.equal(graph.neighbors(b).get(a.id),"link");
  assert.equal(graph.neighbors(a).get(c.id),"tag");
  assert.equal(graph.neighbors(a).size,2);
  assert.equal(graph.neighbors(items[2]).size,0);
});


test("完整模型与旋转预览均有有效的三维三角面",()=>{
  const data=readFileSync(new URL("./public/brain.bin",import.meta.url));
  const atlas=unpackAtlas(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength));
  assert.equal(atlas.detail.indices.length,214256*3);
  assert.ok(atlas.fast.n < atlas.detail.n);
  for (const model of Object.values(atlas)) {
    assert.ok(model.indices.every(index=>index<model.n));
    assert.ok(model.attributes.every(Number.isFinite));
  }
});

test("全库的每条记忆对应独立神经元，旋转后空间距离保持不变",()=>{
  const {items,groups}=library([85,70,12,8,4,3,2,1,1]);
  const {nodes}=distribute(groups);
  assert.equal(nodes.length,items.length);
  assert.equal(new Set(nodes.map(n=>n.item.id)).size,items.length);
  assert.equal(new Set(nodes.map(n=>n.z)).size,nodes.length);
  const branches=arbors(nodes[0]);
  assert.ok(branches.every(({line})=>line.some(v=>v.z!==line[0].z)));
  const m=initialRotation();
  let angle=m;
  for(let i=0;i<800;i++)angle=rotate(angle,.07,.05);
  const rotated=camera(800,600,angle,origin,3);
  const straight=camera(800,600,m,origin,3);
  assert.notEqual(rotated.project(nodes[0]).x,straight.project(nodes[0]).x);
  for(const node of nodes) {
    const p=rotated.project(node);
    const length=Math.hypot((p.x-400)/p.k,(p.y-300)/p.k,p.z);
    assert.ok(Math.abs(length-Math.hypot(node.x,node.y,node.z))<1e-8);
  }
});

test("手机和桌面在不同视角均能定位全部关联并展示六个分类",()=>{
  const {groups}=library([3,17,11,2,1,1]);
  const {nodes,hubs}=distribute(groups);
  for(const [w,h] of [[1062,544],[1222,724],[700,420],[390,599],[320,399]]) {
    const scale=fitScale(w,h);
    const {pivot,zoom}=frameRelations(nodes,w,h,scale);
    for(const yaw of [0,1.2,2.4,4.2]) {
      const angle=rotate(initialRotation(),yaw,yaw*.4);
      const view=camera(w,h,angle,origin,scale);
      for(const hub of hubs)hub.at=view.project(hub);
      const labels=groupLabels(hubs,w,h);
      assert.equal(labels.length,6);
      for(const {x,y,width} of labels) {
        assert.ok(x-width/2>=0 && x+width/2<=w && y>34 && y<h-34);
      }
      const framed=camera(w,h,angle,pivot,zoom*scale,w<700?0:-Math.min(w*.16,170),w<700?-h*.21:0);
      for(const point of nodes) {
        const {x,y}=framed.project(point);
        assert.ok(x>0 && x<w && y>0 && y<h);
      }
    }
  }
});
