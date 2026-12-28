import assert from "node:assert/strict";
import { test, after } from "node:test";
import { mkdtempSync, readFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { profileChanges, profileValues, filterAwards, jsonResume, isSensitive, detailFields, fieldDetails, homePage, awardsPage } from "./public/workspace.js";

// Use a clean settings directory and no legacy database, including on developer machines.
const temp = resolve(tmpdir());
const root = mkdtempSync(join(temp, "zhixia-tests-"));
process.env.ZHIXIA_HOME = root;
process.env.ZHIXIA_DB = join(root,"unused.sqlite");
after(() => {
  if (dirname(resolve(root)) === temp && root.startsWith(join(temp,"zhixia-tests-"))) {
    rmSync(root,{recursive:true,force:true});
  }
});
const vault = await import("./vault.mjs");
vault.initializeVault();

function record(title, category, props) {
  return {
    title, category, notes:"", summary:"", tags:[], aiRead:false,
    fields:Object.entries(props).map(([label,value])=>({label,value}))
  };
}

test("个人档案使用本地绘制的封面并仅显示已遮挡的隐私信息", () => {
  const records = [
    record("自我介绍","个人档案",{姓名:"林&舟",手机号:"private-phone"}),
    record("证件","身份与地址",{身份证号:"private-id"}),
    record("竞赛","竞赛获奖",{级别:"国家级"})
  ];
  const html=homePage(records);
  assert.ok(html.includes("林&amp;舟") && html.includes('id="profile-art"'));
  assert.doesNotMatch(html,/private-phone|private-id|<img/);
  assert.ok(html.includes("<b>3</b> 条资料") && html.includes("<b>1</b> 项荣誉"));
  assert.ok(awardsPage(records).includes('data-level="国家级"'));
  assert.ok(homePage([]).includes("添加个人网站"));
});

test("资料详情默认遮挡敏感字段、备注和摘要，显示前禁止复制", () => {
  const item = {
    ...record("资料卡","个人档案",{姓名:"演示姓名",身份证号:"ID-EXAMPLE",手机:"TEST-PHONE"}),
    summary:"摘要中的私密信息",notes:"备注中的私密信息"
  };
  const original = structuredClone(item);
  const html = fieldDetails(item);
  assert.ok(html.includes("演示姓名"));
  assert.equal(detailFields(item).filter(row=>row.masked).length,4);
  assert.equal(html.match(/disabled title="显示后可复制"/g)?.length,4);
  for (const value of [item.summary,item.notes,"ID-EXAMPLE","TEST-PHONE"]) {
    assert.ok(!html.includes(value));
  }
  assert.deepEqual(item,original);
  assert.ok(!fieldDetails(record("住址","身份与地址",{其他:"隐私内容"})).includes("隐私内容"));
});

test("详情按字段位置区分重名项，安全显示文字和自定义标签", () => {
  const item = record("测试","自定义",{});
  item.fields = [{label:"名称",value:"<b>演示</b>"},{label:"名称",value:"A & B"},{label:'"字段"',value:"第三项"}];
  const html = fieldDetails(item);
  assert.deepEqual(detailFields(item).map(row=>row.key),["0","1","2"]);
  assert.ok(html.includes("&lt;b&gt;演示&lt;/b&gt;") && html.includes("A &amp; B"));
  assert.ok(html.includes("复制&quot;字段&quot;"));
  assert.equal(fieldDetails(record("空白","其他",{})),"");
});

test("从原文件更新多组字段，保留未知字段、授权和记录 ID", () => {
  const original = [
    {...record("基本信息","个人档案",{姓名:"小林",自定义:"保留"}),id:"a",aiRead:true},
    {...record("健康","健康管理",{身高:"178",体重:"72"}),id:"b"},
    {...record("个人自述","个人档案",{姓名:"旧名字"}),id:"c",tags:["个人自述"]}
  ];
  const changes = profileChanges(original,{姓名:"小蓝",体重:"",职业:"编辑",兴趣:"书法"});
  assert.deepEqual(changes.map(item=>item.id),["a","b",undefined]);
  assert.equal(changes[0].aiRead,true);
  assert.equal(changes[0].fields[1].value,"保留");
  assert.equal(changes[2].aiRead,false);
  assert.deepEqual(profileValues(changes),{姓名:"小蓝",身高:"178",职业:"编辑"});
  assert.equal(profileValues(original).姓名,"小林");
  assert.equal(isSensitive(original[2]),true);
  assert.deepEqual(profileChanges(original,profileValues(original)),[]);
});

test("按学年、级别及关键词筛选，简历只含明确选择的结构化内容", () => {
  const rows = [
    record("基本信息","个人档案",{姓名:"小林",电话:"不导出",地址:"不导出",身份证号:"不导出"}),
    record("演讲","竞赛获奖",{时间:"2025年3月5日",级别:"国家级",奖项:"一等奖",来源:"不导出"}),
    record("奖学金","荣誉与奖学金",{时间:"2024-2025",级别:"校级"}),
    record("求学","教育经历",{学校:"测试大学",专业:"物理",开始时间:"2023.09"}),
    record("实习","工作经历",{单位:"工作室",职位:"助理",开始时间:"2026-05"}),
    record("项目","项目经历",{项目名称:"示例",职责:"设计",链接:"example.org"})
  ];
  const selected = filterAwards(rows,{year:"2025",level:"国家级",query:"演讲"},(r,q)=>r.title.includes(q));
  assert.equal(filterAwards(rows,{year:"2025"}).length,2);
  const brief = jsonResume(rows,selected);
  assert.equal(brief.awards.length,1);
  assert.equal(brief.awards[0].date,"2025-03-05");
  assert.ok(!JSON.stringify(brief).includes("不导出"));
  const extra = jsonResume(rows,[],["education","work","projects"]);
  assert.equal(extra.basics,undefined);
  assert.equal(extra.education[0].startDate,"2023-09");
  assert.equal(extra.work[0].position,"助理");
  assert.equal(extra.projects[0].url,"https://example.org/");
});

test("跨分类写入，拒绝过期批次，迁移目录，导入去重并撤销授权", () => {
  assert.deepEqual(vault.readVaultRecords(),[]);
  const saved = vault.saveBatch(profileChanges([],{姓名:"小林",身高:"168",体重:"66"}));
  const path = vault.activePath();
  const index = () => JSON.parse(readFileSync(join(path,".zhixia.json"),"utf8")).entries;
  const files = index().map(entry=>join(path,entry.folder,entry.file));
  assert.equal(new Set(files.map(file=>dirname(file))).size,2);
  assert.ok(files.every(file=>JSON.parse(readFileSync(file,"utf8")).fields.length));
  const share = saved.map(row=>({...row,expectedUpdatedAt:row.updatedAt,aiRead:true}));
  const updated = vault.saveBatch(share);
  assert.equal(vault.searchSharedRecords("",10).length,2);
  assert.ok(files.every(file=>!existsSync(file)));
  assert.throws(()=>vault.saveBatch([record("未保存","测试",{}),share[1]]),{status:409});
  assert.equal(vault.readVaultRecords().length,2);
  const backup = JSON.parse(vault.exportVault("json"));
  assert.match(vault.exportVault("md"),/身高/);
  const copy = join(root,"copy");
  vault.selectVault(copy,"copy");
  assert.equal(vault.readVaultRecords().length,2);
  const revoked = vault.saveBatch(updated.map(row=>({...row,expectedUpdatedAt:row.updatedAt,aiRead:false})));
  assert.equal(vault.getSharedRecord(saved[0].id),undefined);
  assert.ok(vault.deleteMemory(revoked[0].id,revoked[0].updatedAt));
  assert.deepEqual(vault.importVault(backup),{added:1,skipped:1});
  assert.equal(vault.searchSharedRecords("",10).length,0);
  vault.selectVault(path,"open");
  assert.equal(vault.searchSharedRecords("",10).length,2);
});
