import { icon } from "./icons.js";

const entities = {"&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"};
export const h = value => String(value ?? "").replace(/[&<>"']/g, char => entities[char]);

// A section can span multiple existing files. Keep ownership at field level.
const sections = [
  ["基本信息", "个人档案", ["姓名","性别","民族","昵称","职业","所在地"]],
  ["农历生日", "个人档案", ["生日"]],
  ["身高与体重", "健康管理", ["身高","体重"]],
  ["个人主页", "个人网站", ["网址"]],
  ["联系方式", "联系方式", ["手机号","邮箱"]],
  ["居民身份证", "身份与地址", ["公民身份号码"]],
  ["家庭地址", "身份与地址", ["地址"]],
  ["政治面貌", "个人档案", ["政治面貌","成为预备党员日期"]]
];
const aliases = new Map(Object.entries({
  身份证:"公民身份号码",身份证号:"公民身份号码",身份证号码:"公民身份号码",家庭地址:"地址",
  电话:"手机号",手机:"手机号",手机号码:"手机号",电子邮箱:"邮箱",个人网站:"网址",网站:"网址",农历生日:"生日",
  称呼:"昵称",名字:"姓名",所在城市:"所在地",工作职业:"职业",个人主页:"网址"
}));
export const canonical = label => aliases.get(label.trim()) || label.trim();
const sensitive = ["公民身份号码","地址","政治面貌","成为预备党员日期","手机号","邮箱"];
const display = {公民身份号码:"身份证号",地址:"家庭地址",成为预备党员日期:"成为预备党员日期",网址:"个人网站"};
const profileLabels = sections.flatMap(([, , labels]) => labels);
const profileCategories = new Set(sections.map(([, category])=>category));
const awardCategories = ["竞赛获奖","荣誉与奖学金"];
export const isAward = item => awardCategories.includes(item.category);
const privateRecord = item => item.category === "身份与地址" || item.tags.includes("个人自述");
const privateLabel = label => sensitive.includes(canonical(label)) ||
  /身份证|证件号|护照号|银行卡号|手机号|住址|收件地址|密码/.test(label);
export const isPrivateField = (item,label) => privateRecord(item) || privateLabel(label);
export const isSensitive = item => privateRecord(item) || item.fields.some(field => privateLabel(field.label));
export const maskedText = "•••• •••• ••••";

// Keep concealed values out of the rendered text and attributes, including free-form notes.
export function detailFields(item) {
  const fields = item.fields.map(({label,value},index) => ({
    key:String(index), label, value, masked:isPrivateField(item,label)
  }));
  if (item.summary) fields.unshift({key:"summary", label:"摘要", value:item.summary, masked:isSensitive(item)});
  if (item.notes) fields.push({key:"notes", label:"备注", value:item.notes, masked:isSensitive(item)});
  return fields;
}

export function fieldDetails(item) {
  const rows = detailFields(item);
  if (!rows.length) return "";
  return `<dl class="field-details${rows.length===1?" single-field":""}">${rows.map(({key,label,value,masked})=>
    `<div data-field="${key}"${masked?' class="concealed"':""}>
      <dt>${h(label)}</dt>
      <dd><span class="field-text">${masked?maskedText:h(value)}</span>
        <span class="field-actions">
          ${masked?`<button type="button" class="icon-button" data-action="toggle-value" aria-label="显示${h(label)}" title="显示内容" aria-pressed="false">${icon("eye",18)}</button>`:""}
          <button type="button" class="icon-button" data-action="copy-value" aria-label="复制${h(label)}" ${masked?'disabled title="显示后可复制"':'title="复制到系统剪贴板"'}>${icon("copy",17)}</button>
        </span>
      </dd>
    </div>`).join("")}</dl>`;
}
export const field = (record, label) => record.fields.find(entry => entry.label === label)?.value || "";
export const templates = [
  {symbol:"person",title:"个人资料",hint:"姓名、生日、联系方式",action:"edit-profile"},
  {symbol:"trophy",title:"竞赛获奖",labels:["赛事","时间","级别","奖项","作品","组别或赛道","来源"]},
  {symbol:"award",title:"荣誉与奖学金",labels:["荣誉名称","时间","级别","来源"]},
  {symbol:"school",title:"教育经历",labels:["学校","专业","学历","开始时间","结束时间"]},
  {symbol:"work",title:"工作经历",labels:["单位","职位","开始时间","结束时间"]},
  {symbol:"layers",title:"项目经历",labels:["项目名称","职责","开始时间","结束时间","链接"]},
  {symbol:"file",title:"自定义资料",hint:"自由设置分类和字段",action:"new"},
  {symbol:"spark",title:"AI 录入",hint:"粘贴自述或逐题回答",action:"compose"}
];

export function templatePicker() {
  return `<div class="template-grid">${templates.map(({symbol,title,labels,hint,action},i)=>
    `<button type="button" data-action="${action || "template"}" data-index="${i}"><i>${icon(symbol,21)}</i><span><strong>${title}</strong><small>${hint || labels.slice(0,3).join("、")}</small></span></button>`
  ).join("")}</div>`;
}

function ownership(records) {
  const owners = new Map();
  for (const record of records) {
    const card = record.tags.includes("个人卡片");
    if (record.tags.includes("个人自述") || (!card && !profileCategories.has(record.category))) continue;
    record.fields.forEach(({label,value},index)=>{
      const key = canonical(label);
      if (!profileLabels.includes(key)) return;
      const prev = owners.get(key);
      if (!prev || (prev.card && !card)) owners.set(key,{record,index,value,card});
    });
  }
  return owners;
}

export function profileValues(records) {
  return Object.fromEntries([...ownership(records)].map(([key,owner])=>[key,owner.value]));
}

export function profileChanges(records, values) {
  const owners = ownership(records);
  const edits = new Map();
  for (const [label, raw] of Object.entries(values)) {
    const value = raw.trim();
    const owner = owners.get(label);
    if (!profileLabels.includes(label) || value === (owner?.value || "")) continue;
    const [title,category] = sections.find(([, ,labels])=>labels.includes(label));
    const original = owner?.record || records.find(record =>
      record.title === title && record.category === category && !record.aiRead);
    const key = original?.id || title;
    if (!edits.has(key)) {
      edits.set(key, original ? {...structuredClone(original),expectedUpdatedAt:original.updatedAt}
        : {title,category,summary:"",fields:[],notes:"",tags:[],aiRead:false});
    }
    const edit = edits.get(key);
    if (owner) edit.fields[owner.index].value = value;
    else edit.fields.push({label,value});
  }
  for (const edit of edits.values()) edit.fields = edit.fields.filter(item => item.value);
  return [...edits.values()];
}

export function profileEditor(records, scope) {
  const values = profileValues(records);
  const owners = ownership(records);
  const input = key => `<label>${display[key] || key}${owners.get(key)?.record.aiRead ? ' · AI 可读' : ""}
    <input name="${key}" ${scope==="private"?'class="private-value"':""} value="${h(values[key])}" maxlength="400" autocomplete="off" placeholder="${h(({生日:"例如 农历二月初四",身高:"例如 175 cm",体重:"例如 65 kg",网址:"https://"})[key] || "未填写")}"></label>`;
  const group = keys => `<div class="profile-inputs">${keys.map(input).join("")}</div>`;
  return `<form id="profile-form" autocomplete="off"><div class="dialog-body form-body">
    ${scope !== "private" ? group(["姓名","性别","民族","生日","身高","体重","职业","所在地","昵称","网址"]) : ""}
    ${scope === "private" ? group(sensitive) : ""}
    <p id="form-error" class="form-error" role="alert" hidden></p>
    </div><footer class="dialog-footer"><button type="button" class="button secondary" data-action="close-record">取消</button>
    <button type="submit" class="button primary">保存修改</button></footer></form>`;
}

const levels = ["国家级","省级","校级","其他"];
export function awardLevel(item) {
  const level = field(item,"级别");
  if (/国赛|国家/.test(level)) return levels[0];
  if (/省/.test(level)) return levels[1];
  if (/校/.test(level)) return levels[2];
  return levels[3];
}

export function awardDate(item) {
  return field(item,"时间") || field(item,"日期") || "";
}

function dateRank(item) {
  const matches = awardDate(item).match(/\d+/g) || [];
  const year = matches.findLast(value=>value.length === 4);
  const month = matches.find(value=>value.length<=2);
  return Number(year || 0)*100 + Number(month || 0);
}

export function sortedAwards(records) {
  return records.filter(isAward).sort((a,b)=>dateRank(b)-dateRank(a) || b.updatedAt.localeCompare(a.updatedAt));
}

function donut(items) {
  const counts = levels.map(level=>items.filter(item=>awardLevel(item)===level).length);
  let offset = 0;
  const arcs = counts.map((count,i)=>{
    if (!count) return "";
    const length = count/items.length*100;
    const gap = count === items.length ? 0 : Math.min(1.5,length/5);
    const result = `<circle cx="64" cy="64" r="53" pathLength="100" class="level-${i}" stroke="currentColor" stroke-dasharray="${length-gap} 100" stroke-dashoffset="${-offset}" />`;
    offset += length;
    return result;
  }).join("");
  return `<div class="award-split"><div class="ring">
    <svg viewBox="0 0 128 128" aria-hidden="true" fill="none" stroke-width="11">
      ${arcs || '<circle cx="64" cy="64" r="53" stroke="var(--stroke)"/>'}</svg>
    <div><b>${items.length}</b><span>荣誉总数</span></div>
    </div><div class="level-list">${levels.map((level,i)=>i===3 && !counts[i] ? "" :
      `<button data-action="awards" data-level="${level}"><i class="dot level-${i}"></i>${level}<strong>${counts[i]}</strong><small>项</small>${icon("chevron",14)}</button>`
    ).join("")}</div></div>`;
}

function heading(symbol,title,action="") {
  return `<header class="box-heading"><h2>${icon(symbol,20)}${title}</h2>${action}</header>`;
}

function awardItem(item) {
  const level = awardLevel(item);
  const name = field(item,"赛事") || field(item,"荣誉名称") || item.title;
  const prize = field(item,"奖项");
  const detail = [prize,field(item,"作品"),field(item,"组别或赛道")].filter(Boolean).join(" · ");
  return `<button class="prize-row" data-action="view" data-id="${h(item.id)}">
    <span class="medallion level-${levels.indexOf(level)}">${icon(item.category==="竞赛获奖"?"trophy":"award",19)}</span>
    <span class="prize-copy"><strong>${h(name)}</strong><small>${h([awardDate(item),level,detail].filter(Boolean).join(" · "))}</small></span>
    ${icon("chevron",16)}</button>`;
}

// Decorative axons are generated locally. No fields are passed into this canvas.
export function drawCover(canvas) {
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const style = getComputedStyle(canvas);
  const tint = key => style.getPropertyValue("--"+key).trim();
  const a = tint("filament"), b = tint("spark"), c = tint("tip");
  let seed = 836;
  const rand = () => (seed=seed*16807%2147483647)/2147483647;
  ctx.setTransform(canvas.width/1000,0,0,canvas.height/224,0,0);
  ctx.clearRect(0,0,1000,224);
  const point = (x,y,r,col,alpha) => {
    ctx.globalAlpha=alpha;
    ctx.fillStyle=col;
    ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);ctx.fill();
  };
  const glow = (x,y,r,col,alpha) => {
    const gradient=ctx.createRadialGradient(x,y,0,x,y,r);
    gradient.addColorStop(0,col);gradient.addColorStop(1,col+"00");
    point(x,y,r,gradient,alpha);
  };
  const star = (x,y,r,col) => {
    glow(x,y,r*9,col,.14);glow(x,y,r*4,col,.32);
    point(x,y,r,col,.85);point(x,y,r*.5,c,.98);
  };
  ctx.globalCompositeOperation=style.colorScheme==="light"?"source-over":"lighter";
  glow(765,100,216,a,.10);
  glow(541,178,160,b,.08);
  for (let i=0;i<580;i++) {
    const x=rand()*1000,y=rand()*224,r=rand(),col=rand()<.55?a:b;
    if(r>.98)star(x,y,1.3,col);
    else point(x,y,.25+r*.75,col,.12+rand()*.47);
  }
  // Bundles of fine, tapered dendrites with smaller branching fibres.
  function branch(x,y,angle,length,w,col,depth) {
    const n=17,drift=(rand()-.5)*.7;
    let turn=0;
    for(let i=0;i<n;i++){
      const t=i/n;
      turn=turn*.74+(rand()-.5)*.23;
      const theta=angle+turn+drift*t;
      const nx=x+length/n*Math.cos(theta),ny=y+length/n*Math.sin(theta);
      ctx.beginPath();
      ctx.moveTo(x,y);
      ctx.lineTo(nx,ny);
      ctx.strokeStyle=col;
      ctx.lineWidth=Math.max(.28,w*(1-t*.91));
      ctx.globalAlpha=.36-t*.19;
      ctx.stroke();
      if(depth && (i===6 || i===12 || i===16)) {
        branch(nx,ny,theta+(i===16?0:(rand()>.5?1:-1)*(.32+rand()*.49)),length*(.39+rand()*.38),w*.48,col,depth-1);
      }
      if(rand()<.062) star(nx,ny,.32+rand()*.72,col);
      x=nx;y=ny;
    }
  }
  ctx.lineCap="round";
  function neuron(x,y,scale,col) {
    for(let i=0;i<11;i++) {
      const angle=i*(Math.PI*2/11)+rand()*.35;
      const size=scale*(65+rand()*76);
      branch(x,y,angle,size,scale*(2+rand()*3),col,2);
      for(let j=0;j<3;j++) branch(x,y,angle+rand()*.23-.1,size*.94,.89,col,1);
    }
    glow(x,y,44*scale,col,.34);
    glow(x,y,15*scale,col,.58);
    for(let i=0;i<130;i++){
      const angle=rand()*6.28,r=(5+rand()**2*22)*scale;
      point(x+r*Math.cos(angle),y+r*Math.sin(angle),rand()*.9,col,rand()*.8);
    }
    star(x,y,5*scale,col);
  }
  neuron(937,29,.52,b);
  neuron(516,167,.45,b);
  neuron(751,93,1.12,a);
  for(let i=0;i<76;i++){
    const spread=rand()-.5,col=i%3?a:b;
    ctx.beginPath();ctx.moveTo(70,255+spread*50);
    ctx.bezierCurveTo(430,145+160*spread,459,123-spread*214,603,129+spread*38);
    ctx.bezierCurveTo(750,135+spread*260,814,-8-spread*173,1040,114+spread*128);
    ctx.lineWidth=rand()*.53+.28;ctx.strokeStyle=col;ctx.globalAlpha=.05+rand()*.21;ctx.stroke();
  }
  for (let i=0;i<460;i++){
    const x=280+rand()*800,y=118+55*Math.cos((x-224)/103)+(rand()-.5)*105;
    if (rand()>.96) star(x,y,1.2+rand()*.85,i%2?a:b);
    else point(x,y,.3+rand()*.63,i%2?a:b,rand()*.7);
  }
  ctx.globalAlpha=1;
  ctx.globalCompositeOperation="source-over";
}

export function homePage(items) {
  const info = profileValues(items);
  const name = info.姓名 || info.昵称 || info.称呼 || "我的档案";
  const awards = sortedAwards(items);
  const basic = ["姓名","性别","民族","生日","身高","体重",...["职业","所在地","昵称"].filter(key=>info[key])];
  const locked = sensitive.filter(label=>info[label]);
  const website = info.网址?.replace(/^https?:\/\//i,"").replace(/\/$/,"");
  const edit = (scope,title) => `<button class="edit-link" data-action="edit-profile" data-scope="${scope}" aria-label="${title}">${icon("edit",15)} 编辑</button>`;
  const more = items.filter(item=>item.tags.some(tag=>["个人卡片","个人自述"].includes(tag)) || ["工作经历","教育经历","项目经历"].includes(item.category));
  const factIcons = {姓名:"person",性别:"people",民族:"globe",生日:"cake",身高:"ruler",体重:"scale",职业:"work",所在地:"pin",昵称:"contact"};
  const categories = new Set(items.map(item=>item.category)).size;
  return `<section class="cover">
    <canvas id="profile-art" aria-hidden="true" width="2400" height="538"></canvas>
    <div class="portrait">${name==="我的档案"?icon("person",40):h(Array.from(name)[0])}</div>
    <div class="cover-copy">
      <div class="cover-title"><h1>${h(name)}</h1>
        <button class="cover-edit" data-action="edit-profile">${icon("edit",14)} 编辑档案</button>
      </div>
      <button class="cover-url" data-action="edit-profile" data-focus="网址">${icon(website?"globe":"plus",15)}${h(website || "添加个人网站")}</button>
      <nav class="profile-stats" aria-label="档案概览">
        <a href="#records" data-action="all-records"><b>${items.length}</b> 条资料</a>
        <a href="#overview"><b>${categories}</b> 个分类</a>
        <a href="#awards"><b>${awards.length}</b> 项荣誉</a>
      </nav>
    </div>
    <a class="cover-link" href="#overview" aria-label="探索记忆网络" title="探索记忆网络">${icon("brain",16)} 探索记忆网络 ${icon("external",14)}</a>
  </section>
  <div class="dashboard">
    <div class="stack">
      <section class="sheet basic-sheet">${heading("person","基本信息",edit("basic","编辑基本信息"))}
        <div class="fact-grid">${basic.map(label=>`<button class="fact" data-action="edit-profile" data-focus="${label}">
          ${icon(factIcons[label],16)}
          <span>${label}</span><strong>${h(info[label] || "未填写")}</strong></button>`).join("")}</div>
      </section>
      <section class="sheet private-sheet">${heading("shield","隐私信息",edit("private","编辑隐私信息"))}
        ${locked.length ? locked.map(label=>`<div class="secret-line"><span>${display[label] || label}</span>
          <strong>••••••••</strong><button class="icon-button" data-action="reveal-field" data-label="${label}" aria-label="显示${display[label] || label}" aria-pressed="false">${icon("eye",17)}</button></div>`).join("") :
          '<button class="add-line" data-action="edit-profile" data-scope="private">＋ 添加联系方式、证件或地址</button>'}
      </section>
      ${more.length ? `<section class="sheet">${heading("book","经历与自述")}${more.map(record=>`<button class="history-line" data-action="view" data-id="${h(record.id)}">${h(record.title)}${icon("chevron",16)}</button>`).join("")}</section>` : ""}
    </div>
    <div class="stack">
      <section class="sheet honors-sheet">${heading("trophy","荣誉概览",`<a href="#awards" class="edit-link">查看全部 ${icon("chevron",15)}</a>`)}
        ${donut(awards)}
      </section>
      <section class="sheet recent-sheet">${heading("clock","近期荣誉")}
        ${awards.slice(0,4).map(awardItem).join("") || '<button class="add-line" data-action="template" data-index="1">＋ 添加第一项荣誉</button>'}
      </section>
    </div>
  </div>`;
}

export function awardsPage(items) {
  const awards = sortedAwards(items);
  const years = [...new Set(awards.map(item=>awardDate(item).match(/\d{4}/g)?.at(-1)).filter(Boolean))].sort().reverse();
  const options = values => values.map(value=>`<option>${h(value)}</option>`).join("");
  const choices = [...levels];
  if (!awards.some(item=>awardLevel(item)==="其他")) choices.pop();
  const tabs = choices.map((level,i)=>`<button class="award-switch level-${i}" type="button" data-action="filter-level" data-level="${level}" aria-pressed="false">
    ${icon(i===0?"trophy":"award",22)}<span>${level}</span><strong>0</strong>${icon("check",15)}</button>`).join("");
  return `<div class="page-heading"><div><h1>荣誉墙</h1><p>竞赛、荣誉与奖学金 · 共 ${awards.length} 项</p></div>
    <button class="button secondary" data-action="resume">${icon("download",16)} 导出简历</button></div>
    <div class="award-strip" role="group" aria-label="按荣誉级别筛选">${tabs}</div>
    <section class="sheet award-library">
      <div class="award-tools">
        <input type="search" placeholder="搜索赛事、奖项或作品" aria-label="搜索荣誉" id="award-query">
        <select id="award-year" aria-label="年份"><option value="">全部年份</option>${options(years)}</select>
        <select id="award-type" aria-label="荣誉类型"><option value="">全部类型</option>${options(awardCategories)}</select>
      </div>
      <div id="award-list"></div>
    </section>`;
}

export function filterAwards(items, {level, type, year, query}, matches) {
  return sortedAwards(items).filter(record=>
    (!level || awardLevel(record)===level) &&
    (!type || record.category===type) &&
    (!year || awardDate(record).match(/\d{4}/g)?.at(-1)===year) &&
    (!query || matches(record,query)));
}

export function renderAwards(filtered, pool, selectedLevel) {
  for (const button of document.querySelectorAll(".award-switch")) {
    const level = button.dataset.level;
    button.setAttribute("aria-pressed",String(level===selectedLevel));
    button.querySelector("strong").textContent = pool.filter(item=>awardLevel(item)===level).length;
  }
  let previous;
  const rows = filtered.map(record=>{
    const year = awardDate(record).match(/\d{4}/g)?.at(-1) || "时间待补充";
    const title = previous === year ? "" : `<h3>${h(year)}</h3>`;
    previous = year;
    return title + awardItem(record);
  }).join("");
  document.querySelector("#award-list").innerHTML = `<div class="count-line">共 ${filtered.length} 项<button class="text-button" data-action="clear-awards">重置筛选</button></div>${rows || '<div class="empty">暂无符合条件的荣誉</div>'}`;
}

function resumeDate(value) {
  const parts = /^(\d{4})(?:[-.年/](\d{1,2})(?:[-.月/](\d{1,2}))?)?[年月日]?$/.exec(value);
  if (!parts) return;
  const [, year, month, day] = parts;
  if (month && (+month < 1 || +month > 12)) return;
  if (day && (+day < 1 || +day > new Date(+year, +month, 0).getDate())) return;
  return [year,month,day].filter(Boolean).map(part=>part.padStart(2,"0")).join("-");
}

function website(value) {
  if (!value) return;
  try {
    const url = new URL(/^https?:\/\//i.test(value) ? value : "https://" + value);
    if (!url.username && !url.password && url.hostname.includes(".")) return url.href;
  } catch { /* A free-form field may contain a description instead of a URL. */ }
}

export function jsonResume(records, selected=sortedAwards(records), include=["basics","awards"]) {
  const info = profileValues(records);
  const data = {};
  if (include.includes("basics")) data.basics = { name:info.姓名 || info.昵称, label:info.职业, url:website(info.网址) };
  if (include.includes("awards")) data.awards = selected.map(record=>{
    const date = awardDate(record);
    return {
      title:record.title,
      date:resumeDate(date),
      summary:[date,field(record,"级别"),field(record,"奖项"),field(record,"作品"),field(record,"组别或赛道")].filter(Boolean).join(" · ")
    };
  });
  const categories = {education:"教育经历",work:"工作经历",projects:"项目经历"};
  for (const [key, category] of Object.entries(categories)) {
    if (!include.includes(key)) continue;
    data[key] = records.filter(item=>item.category===category).map(item=>{
      const value = label => field(item,label) || undefined;
      const dates = {startDate:resumeDate(value("开始时间")),endDate:resumeDate(value("结束时间"))};
      if (key==="education") return {...dates,institution:value("学校") || item.title,area:value("专业"),studyType:value("学历")};
      if (key==="work") return {...dates,name:value("单位") || item.title,position:value("职位")};
      return {...dates,name:value("项目名称") || item.title,description:value("职责"),url:website(value("链接"))};
    });
  }
  return data;
}
