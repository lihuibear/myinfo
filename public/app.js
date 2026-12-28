import { mountNetwork, relations } from "./network.js";
import { h, homePage, templates, templatePicker, profileEditor, profileValues, profileChanges,
  awardLevel, awardsPage, filterAwards, renderAwards, jsonResume, isSensitive, isPrivateField, maskedText, detailFields, fieldDetails, drawCover } from "./workspace.js";
import { icon } from "./icons.js";
import { profilePage } from "./profile.js";
import { categoryCatalog, demoRecords } from "./demo.js";

const $ = selector => document.querySelector(selector);
const main = $("#main");
const recordDialog = $("#record-dialog");
const searchDialog = $("#search-dialog");
const discardDialog = $("#discard-dialog");
const recordTrail = [];
const navItems = [
  ["profile", "我的档案", "person"],
  ["records", "资料库", "folder"],
  ["awards", "荣誉墙", "trophy"],
  ["overview", "记忆网络", "brain"],
  ["compose", "AI 录入", "spark"],
  ["ai", "AI 访问权限", "shield"],
  ["files", "文件与备份", "archive"]
];
const selectedIds = new Set();
let awardFilter = {};
let sortOrder = "updated";
const dateFormat = new Intl.DateTimeFormat("zh-CN", { month: "short", day: "numeric" });
const fullDateFormat = new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium", timeStyle: "short" });
let records = [];
let config;
let preview = false;
let loadError = "";
let storageError = "";
let fileFeedback = null;
let network;
let openedRecordId;
let locateOnOpen;
let originalForm;

let selectedCategory = "";
let recordFilter = "";
let accessFilter = "";
let toastTimer;

const palettes = [
  ["ocean","深海青"],["nebula","星云紫"],["glacier","冰川蓝"],
  ["ember","暮光橙"],["porcelain","白瓷青"],["linen","杏仁米"]
];
function preference(key) {
  try { return localStorage.getItem("zhixia-"+key); } catch { return null; }
}
function remember(key,value) {
  try { localStorage.setItem("zhixia-"+key,value); } catch { /* Current window only. */ }
}
let libraryView = preference("layout")==="grid" ? "grid" : "list";

function setTheme(value) {
  const [id,name] = palettes.find(([key])=>key===value) || palettes[0];
  const root = document.documentElement;
  root.classList.add("switching-theme");
  root.dataset.theme = id;
  $('meta[name="theme-color"]').content = getComputedStyle(root).getPropertyValue("--canvas").trim();
  const button = $("#theme-switch");
  if (button) {
    button.title = "切换主题 · "+name;
    button.querySelector("span").textContent = name;
    for (const option of document.querySelectorAll("[data-palette]")) {
      option.setAttribute("aria-pressed",String(option.dataset.palette===id));
    }
  }
  drawCover($("#profile-art"));
  requestAnimationFrame(()=>root.classList.remove("switching-theme"));
}
setTheme(preference("theme"));
window.addEventListener("storage",event=>{
  if (event.key==="zhixia-theme" || event.key===null) setTheme(preference("theme"));
});

function themePicker() {
  const current = document.documentElement.dataset.theme;
  const name = palettes.find(([id])=>id===current)[1];
  return `<button class="theme-switch" type="button" id="theme-switch" popovertarget="theme-menu" aria-label="切换主题" title="切换主题 · ${name}">
      ${icon("palette",18)}<span>${name}</span>${icon("down",13)}
    </button>
    <section id="theme-menu" popover aria-label="外观主题">
      <header><strong>外观主题</strong><button type="button" class="icon-button" popovertarget="theme-menu" popovertargetaction="hide" aria-label="关闭主题选择">${icon("close",17)}</button></header>
      <div class="palette-grid">${palettes.map(([id,label])=>`
        <button type="button" data-action="theme" data-palette="${id}" aria-pressed="${id===current}">
          <span class="preview-window" data-theme="${id}" aria-hidden="true"><i></i><i></i><i></i></span>
          <span>${label}${icon("check",15)}</span>
        </button>`).join("")}</div>
    </section>`;
}

async function request(path, { method = "GET", body, headers = {} } = {}) {
  let response;
  try {
    response = await fetch(`/api/${path}`, {
      method,
      headers: {
        "X-Zhixia": "workspace",
        ...(config ? { "X-Zhixia-Vault": config.vaultId } : {}),
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...headers
      },
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
  } catch {
    throw new Error("无法连接本机知匣，请确认软件正在运行。");
  }
  if (!response.ok) {
    const data = await response.json();
    throw new Error(data.error);
  }
  return response;
}

async function api(path, options) {
  const response = await request(path, options);
  return response.status === 204 ? null : response.json();
}

function route() {
  const path = location.hash.slice(1);
  return {
    page: navItems.some(([id]) => id === path) ? path : "profile",
    category: path === "records" ? selectedCategory : ""
  };
}

function visibleRecords() {
  return preview ? demoRecords : records;
}

const categoryIcons = new Map([
  ["身份与地址","shield"],["个人网站","globe"],["联系方式","contact"],
  ...templates.filter(item=>item.labels).map(item=>[item.title,item.symbol])
]);

function categoryInfo(name) {
  const index = categoryCatalog.findIndex(category => category.name === name);
  const paletteIndex = index >= 0 ? index : [...name].reduce((sum, char) => sum + char.codePointAt(0), 0) % categoryCatalog.length;
  return { ...categoryCatalog[paletteIndex], name, paletteIndex, icon: categoryIcons.get(name) || categoryCatalog[index]?.icon || "file" };
}

function groupRecords(items = visibleRecords()) {
  const counts = new Map();
  for (const { category } of items) counts.set(category, (counts.get(category) || 0) + 1);
  return [...counts].map(([name, count]) => ({ ...categoryInfo(name), count })).sort((a, b) => b.count - a.count);
}

function openCategory(name) {
  selectedCategory = name;
  recordFilter = "";
  accessFilter = "";

  selectedIds.clear();
  if (route().page === "records") render();
  else location.hash = "#records";
}

function glyph(name, variant) {
  return `<span class="glyph tone-${variant}">${icon(name, 19)}</span>`;
}

function orderedGroups() {
  return groupRecords().sort((a,b)=>Number(b.name==="个人档案")-Number(a.name==="个人档案"));
}

function renderShell(current) {
  document.body.classList.toggle("exploring", current.page === "overview" && !loadError && !storageError);
  const nav = ([id,title,symbol]) => {
    const active = current.page === id && !current.category;
    return `<a class="side-item" href="#${id}" ${id === "records" ? 'data-action="all-records"' : ""} ${active ? 'aria-current="page"' : ""}>${icon(symbol,19)}${title}</a>`;
  };
  const groups = orderedGroups();
  const categories = groups.map(({name,count},index)=>`<a class="side-item category" data-action="category" data-category="${h(name)}" href="#records"
    ${current.category===name?'aria-current="page"':""}><i class="dot cat-${index%6}"></i><span>${h(name)}</span><small>${count}</small></a>`).join("");
  $("#rail").innerHTML = `<a class="brand" href="#profile"><span>${icon("nexus",32)}</span>知匣</a>
    <nav aria-label="主导航">${navItems.slice(0,5).map(nav).join("")}
      ${categories?`<div class="rail-divider"></div><h2>资料分类</h2>${categories}`:""}
    </nav>
    <footer>${navItems.slice(5).map(nav).join("")}
      <div class="local-state ${storageError || loadError?"offline":""}">${icon("shield",18)}${storageError || loadError ? "资料库未连接":"仅存本机"}<i></i></div>
    </footer>`;
  const title = navItems.find(([id])=>id === current.page)[1];
  document.title = "知匣 · " + title;
  $("#topbar").innerHTML = `
    <div class="crumb"><button class="icon-button" aria-label="切换侧栏" data-action="menu">${icon("sidebar",19)}</button>
      <span>个人空间</span>${icon("chevron",14)}<strong>${h(current.category || title)}</strong>
    </div>
    <div class="actions">
      ${themePicker()}
      <button class="search-trigger" type="button" aria-label="${current.page==="overview"?"在网络中查找":"搜索全部资料"}" data-action="search">${icon("search",17)}<span>${current.page==="overview"?"在网络中查找":"搜索资料"}</span><kbd>Ctrl K</kbd></button>
      <button class="button primary" data-action="create">${icon("plus",18)} 添加资料</button>
    </div>`;
}

function closeMenu() {
  document.body.classList.remove("menu-open");
}

function showProfileEditor(scope, focus) {
  if (storageError) { location.hash = "#files"; return; }
  openedRecordId = null;
  const picker = recordDialog.open && recordDialog.querySelector(".template-grid");
  openRecord(dialogHeader(scope==="private" ? "编辑隐私信息" : "编辑档案",scope==="private"?"点入输入框查看内容，移开焦点后隐藏":"",scope==="private"?"lock":"person") + profileEditor(records,scope));
  if (picker) recordDialog.querySelector(".dialog-footer .secondary").dataset.action = "cancel-edit";
  if (scope!=="private") recordDialog.querySelector("input[name='"+(focus || "姓名")+"']")?.focus();
}

async function applyChanges(changes) {
  if (!changes.length) return;
  const {saved} = await api("batch",{method:"POST",body:{records:changes}});
  const ids = new Set(saved.map(record=>record.id));
  records = [...saved,...records.filter(record=>!ids.has(record.id))];
  setPreview(false);
  selectedIds.clear();
  render();
}

function showBatch(action) {
  const selected = records.filter(record=>selectedIds.has(record.id));
  if (!selected.length) return;
  const move = action==="move";
  const title = move ? "移动分类" : action==="share" ? "允许 AI 读取" : "撤销 AI 授权";
  openRecord(`${dialogHeader(title,`已选择 ${selected.length} 条资料`,move?"folder":"shield")}
    <form id="batch-form" data-mode="${action}"><div class="dialog-body form-body">
    ${move ? `<label>目标分类<input name="category" required list="targets" maxlength="24" placeholder="选择或输入分类" autofocus></label>
      <datalist id="targets">${groupRecords().map(group=>`<option value="${h(group.name)}"></option>`).join("")}</datalist>
      <p>档案和荣誉墙按分类展示。移出对应分类后，仍可在资料库中查看。</p>` :
        `<p>${action==="share"?"本机 MCP 客户端将能读取以下资料的所有字段和备注。":"后续 MCP 查询将无法读取以下资料。"}</p>`}
    <ul class="selection-list">${selected.map(item=>`<li>${h(item.title)}</li>`).join("")}</ul>
    <p id="form-error" role="alert" class="form-error" hidden></p></div>
    <footer class="dialog-footer"><button type="button" class="button secondary" data-action="close-record">取消</button>
    <button class="button primary" type="submit">确认${title}</button></footer></form>`);
}

async function submitChanges(form) {
  const values = Object.fromEntries(new FormData(form));
  const mode = form.dataset.mode;
  const changes = mode ? records.filter(record=>selectedIds.has(record.id)).map(record=>({
    ...record, expectedUpdatedAt:record.updatedAt,
    ...(mode==="move"?{category:values.category}:{aiRead:mode==="share"})
  })) : profileChanges(records,values);
  form.querySelector('[type="submit"]').disabled = true;
  try {
    await applyChanges(changes);
    if (recordDialog.contains(form)) recordDialog.close();
    if (changes.length) notify(`已更新 ${changes.length} 条资料`);
  } catch(error) {
    if (recordDialog.contains(form)) formError(error.message);
  } finally {
    form.querySelector('[type="submit"]').disabled = false;
  }
}

function updateAwards() {
  for (const field of ["query","year","type"]) awardFilter[field] = $("#award-"+field).value;
  const pool = filterAwards(records,{...awardFilter,level:""},matches);
  const filtered = awardFilter.level ? pool.filter(item=>awardLevel(item)===awardFilter.level) : pool;
  renderAwards(filtered,pool,awardFilter.level);
}

function chooseResume() {
  const selected = filterAwards(records,awardFilter,matches);
  const option = (key, title, checked=false) => `<label><input type="checkbox" value="${key}" ${checked?"checked":""}>${title}</label>`;
  const extra = [["education","教育经历"],["work","工作经历"],["projects","项目经历"]]
    .map(([key,title])=>{
      const count = records.filter(item=>item.category===title).length;
      return count ? option(key,title+" · "+count+" 条") : "";
    }).join("");
  openRecord(`${dialogHeader("导出 JSON Resume","","download")}
    <div class="dialog-body"><p>选择写入简历的内容，下载前请核对预览。</p>
    <div class="resume-options">
      ${option("basics","基本信息 · 姓名或昵称、职业、个人网站",true)}
      ${selected.length ? option("awards","当前筛选的荣誉 · "+selected.length+" 项",true) : ""}
      ${extra}
    </div>
    <details class="resume-preview" open><summary>预览导出内容</summary><pre></pre></details></div>
    <footer class="dialog-footer"><button class="button secondary" data-action="close-record">取消</button>
      <button class="button primary" data-action="download-resume">下载 resume.json</button></footer>`);
  const options = $(".resume-options");
  function previewSelection() {
    const include = [...options.querySelectorAll("input:checked")].map(input=>input.value);
    const content = JSON.stringify(jsonResume(records,selected,include),null,2);
    $(".resume-preview pre").textContent = content;
    $('[data-action="download-resume"]').disabled = !include.length;
  }
  options.onchange = previewSelection;
  previewSelection();
}


function relatedMemories(record) {
  const items = visibleRecords();
  const neighbors = relations(items).neighbors(record);
  const sameCategory = items.filter(other=>other.id!==record.id && other.category===record.category && !neighbors.has(other.id));
  const related = [...items.filter(item=>neighbors.get(item.id)==="link"),
    ...items.filter(item=>neighbors.get(item.id)==="tag"), ...sameCategory.slice(0,Math.max(0,5-neighbors.size))];
  if (!related.length) return "";
  const link = other => {
    const kind = neighbors.get(other.id);
    const reason = kind==="link" ? "双向链接" : kind==="tag" ? "共同标签" : "同一分类";
    const symbol = other.glyph || categoryInfo(other.category).icon;
    return `<button type="button" data-action="view" data-id="${h(other.id)}">
      <i>${icon(symbol,16)}</i><span>${h(other.title)}</span><small>${reason}</small>${icon("chevron",15)}</button>`;
  };
  return `<section class="related"><h3>${icon("graph",16)} 相关资料 <small>${related.length} 条</small></h3>
    ${related.slice(0,3).map(link).join("")}
    ${related.length>3?`<details><summary>其余 ${related.length-3} 条 ${icon("down",14)}</summary>${related.slice(3).map(link).join("")}</details>`:""}
  </section>`;
}

function previewBanner() {
  if (!preview) return "";
  return `<div class="preview-banner">
    ${icon("info", 17)}<span><strong>示例预览</strong> 这些资料仅用于演示。</span>
    <button class="text-button" data-action="leave-preview" type="button">退出预览 ${icon("chevron", 14)}</button>
  </div>`;
}

function accessBadge(shared) {
  return shared
    ? `<span class="access-badge shared">${icon("spark", 13)} AI 可读</span>`
    : `<span class="access-badge private">${icon("lock", 13)} 仅自己</span>`;
}

function recordRow(record) {
  const details = categoryInfo(record.category);
  return `<button class="record-row" type="button" data-action="view" data-id="${h(record.id)}">
    ${glyph(record.glyph || details.icon, details.paletteIndex)}
    <span class="record-copy"><strong>${h(record.title)}</strong><span>${h(isSensitive(record) ? record.category : record.summary || record.category)}</span></span>
    ${accessBadge(record.aiRead)}
    <time datetime="${h(record.updatedAt)}">${dateFormat.format(new Date(record.updatedAt))}</time>
    <span class="row-chevron">${icon("chevron", 16)}</span>
  </button>`;
}

function emptyRecords() {
  return `<div class="empty">
    ${glyph("archive", 0)}<h3>还没有记忆</h3><p>添加一项个人资料，把它放入相应的记忆区域。</p>
    <div class="button-row"><button class="button primary" type="button" data-action="new">${icon("plus", 17)} 新建记忆</button><button class="button secondary" type="button" data-action="show-preview">查看示例</button></div>
  </div>`;
}

function matches(record, keyword) {
  const searchable = [
    record.title, record.category, record.summary, record.notes, ...record.tags,
    ...record.fields.flatMap(({ label, value }) => [label, value])
  ].join("\n").toLocaleLowerCase();
  return keyword.trim().toLocaleLowerCase().split(/\s+/).every(term => searchable.includes(term));
}

function libraryRow(record, tone) {
  const {id,title,category,updatedAt,tags} = record;
  const symbol = record.glyph || categoryInfo(category).icon;
  const summary = isSensitive(record) ? "" : record.summary || tags.slice(0,3).join(" · ");
  const date = new Date(updatedAt);
  return `<div class="manage-row cat-${tone%6}">
    ${preview?"":`<input type="checkbox" data-select="${h(id)}" aria-label="选择${h(title)}" ${selectedIds.has(id)?"checked":""}>`}
    <button class="record-row" type="button" data-action="view" data-id="${h(id)}">
      <span class="glyph">${icon(symbol,19)}</span>
      <span class="record-copy"><strong>${h(title)}</strong>${summary?`<span>${h(summary)}</span>`:""}</span>
      <span class="library-category"><i class="dot"></i>${h(category)}</span>
      ${accessBadge(record.aiRead)}
      <time datetime="${h(updatedAt)}" title="${fullDateFormat.format(date)}">${date.toLocaleDateString("zh-CN",{year:"numeric",month:"2-digit",day:"2-digit"})}</time>
    </button>
    ${preview?"":`<button class="icon-button" title="编辑资料" aria-label="编辑${h(title)}" data-action="edit-row" data-id="${h(id)}">${icon("edit",16)}</button>`}
  </div>`;
}

function renderRecords() {
  const { category } = route();
  const all = visibleRecords();
  const matchesQuery = all.filter(record=>(!category || record.category===category) && matches(record,recordFilter));
  const filtered = matchesQuery.filter(record=>!accessFilter || record.aiRead===(accessFilter==="shared"));
  const shared = matchesQuery.filter(record=>record.aiRead).length;
  const counts = {"":matchesQuery.length,shared,private:matchesQuery.length-shared};
  for (const button of main.querySelectorAll("[data-access]")) {
    button.setAttribute("aria-pressed",String(button.dataset.access===accessFilter));
    button.querySelector("small").textContent = counts[button.dataset.access];
  }
  for (const button of main.querySelectorAll("[data-layout]")) {
    button.setAttribute("aria-pressed",String(button.dataset.layout===libraryView));
  }
  $(".records-panel").dataset.view = libraryView;
  if (sortOrder==="name") filtered.sort((a,b)=>a.title.localeCompare(b.title,"zh-CN"));
  else {
    const key = sortOrder==="created"?"createdAt":"updatedAt";
    filtered.sort((a,b)=>(b[key] || b.updatedAt).localeCompare(a[key] || a.updatedAt));
  }
  const available = new Set(filtered.map(record=>record.id));
  for (const id of selectedIds) if (!available.has(id)) selectedIds.delete(id);
  const count = selectedIds.size;
  $("#record-count").classList.toggle("batch-active",count>0);
  $("#record-count").innerHTML = `
    ${!preview && filtered.length ? '<input type="checkbox" id="select-all" aria-label="全选筛选结果">' : ""}
    ${count ? `<strong>已选 ${count} 条</strong><button class="text-button" data-action="batch" data-mode="move">移动分类</button>
      <button class="text-button" data-action="batch" data-mode="share">授权 AI</button>
      <button class="text-button" data-action="batch" data-mode="revoke">撤销授权</button>
      <button class="text-button" data-action="clear-selection">取消选择</button>` :
      `<span class="library-total">${libraryView==="list"?"资料名称 · ":"共 "}${filtered.length} 条</span>
      ${libraryView==="list" && filtered.length?`<span class="column-category">分类</span><span class="column-access">读取权限</span><span class="column-date">更新时间</span><span class="column-edit">${preview?"":"操作"}</span>`:""}`}
    `;
  const selectAll = $("#select-all");
  if (selectAll) {
    selectAll.checked = count === filtered.length;
    selectAll.indeterminate = count>0 && count<filtered.length;
  }
  const colors = new Map(orderedGroups().map((group,i)=>[group.name,i]));
  $("#record-results").innerHTML = filtered.length
    ? `<div class="record-list">${filtered.map(record=>libraryRow(record,colors.get(record.category))).join("")}</div>`
    : all.length ? `<div class="empty">${glyph("search", 1)}<h3>没有符合条件的资料</h3><button type="button" class="text-button" data-action="reset-filters">清除筛选</button></div>` : emptyRecords();
}

function recordsPage(groups, current) {
  const options = [...new Set([...groups.map(group => group.name), ...(current.category ? [current.category] : [])])]
    .map(name => `<option value="${h(name)}"${name === current.category ? " selected" : ""}>${h(name)}</option>`).join("");
  const access = (key,label) => `<button type="button" data-action="access" data-access="${key}">${label}<small></small></button>`;
  const layout = (key,label,symbol) => `<button type="button" title="${label}" aria-label="${label}" data-action="layout" data-layout="${key}">${icon(symbol,17)}</button>`;
  return `<div class="page-heading library-heading">
    <div><h1>资料库</h1><p>${visibleRecords().length} 条资料 <b>·</b> ${groups.length} 个分类</p></div>
    <div class="view-toggle" role="group" aria-label="浏览方式">${layout("list","列表视图","list")}${layout("grid","卡片视图","dashboard")}</div>
  </div>
  ${previewBanner()}
  <section class="records-panel ${preview?"sample-library":""}" aria-label="信息项列表">
    <div class="library-tools">
      <div class="access-tabs" role="group" aria-label="读取权限">${access("","全部")}${access("private","仅自己")}${access("shared","AI 可读")}</div>
      <div class="filter-bar">
        <label class="input-with-icon">${icon("search", 17)}<input id="record-filter" type="search" autocomplete="off" aria-label="查找信息项" placeholder="搜索标题、标签或字段" value="${h(recordFilter)}"></label>
        <label class="select-with-icon"><select id="category-filter" aria-label="分类"><option value="">全部分类</option>${options}</select>${icon("down", 14)}</label>
        <label class="select-with-icon sort-select">${icon("sort",16)}<select id="sort-order" aria-label="排序"><option value="updated">最近修改</option><option value="created" ${sortOrder==="created"?"selected":""}>最近添加</option><option value="name" ${sortOrder==="name"?"selected":""}>按名称</option></select>${icon("down",14)}</label>
      </div>
    </div>
    <div class="result-count" id="record-count" aria-live="polite"></div>
    <div id="record-results"></div>
  </section>`;
}

function aiPage() {
  const shared = records.filter(record => record.aiRead);
  return `<div class="page-heading"><div><h1>AI 访问权限</h1><p>通过本机 MCP 让 AI 查询你授权的资料。</p></div><span class="status-tag">${icon("lock", 15)} 本地 · 只读</span></div>
  <div class="notice">${icon("shield", 20)}<div><strong>使用本地运行的 AI 客户端与模型</strong><p>MCP 通过本机进程返回资料。联网客户端或云模型可能上传收到的内容。</p></div></div>
  <div class="ai-grid">
    <section class="panel">
      <div class="panel-header"><div><h2>${icon("plug",19)}连接本地客户端</h2><p>将配置添加到支持 stdio MCP 的客户端。</p></div></div>
      <div class="ai-body">
        <div class="code-header">${icon("terminal", 17)}<span>MCP 配置</span><button class="button secondary small" type="button" data-action="copy-config">${icon("copy", 15)} 复制配置</button></div>
        <pre id="mcp-config">${h(JSON.stringify(config.mcpConfig, null, 2))}</pre>
        <div class="tool-info"><code>search_personal_info</code><span>查找已授权的资料和 ID</span></div>
        <div class="tool-info"><code>get_personal_info</code><span>通过 ID 读取内容与字段</span></div>
      </div>
    </section>
    <section class="panel">
      <div class="panel-header"><div><h2>${icon("shield",19)}资料读取范围</h2><p>授权覆盖整条资料，包括全部字段和备注。</p></div></div>
      <div class="permission-metrics">
        <a href="#records" data-action="manage-sharing" data-access="private">${icon("lock",16)}仅自己 <strong>${records.length-shared.length}</strong>${icon("chevron",15)}</a>
        <a href="#records" data-action="manage-sharing" data-access="shared">${icon("spark",16)}AI 可读 <strong>${shared.length}</strong>${icon("chevron",15)}</a>
      </div>
      ${shared.length ? `<div class="record-list compact">${shared.map(recordRow).join("")}</div>` : `<div class="empty">${glyph("lock", 0)}<h3>暂无授权</h3><p>你可以在资料库勾选要分享的资料，点击「授权 AI」。</p><a href="#records" data-action="all-records" class="text-button">前往资料库 ${icon("arrow",15)}</a></div>`}
    </section>
  </div>
  <section class="panel db-panel">
    ${glyph("archive", 0)}<div><h2>资料库目录</h2><code>${h(config.vaultPath)}</code></div>
  </section>`;
}

function filesPage() {
  return `<div class="page-heading">
    <div><h1>文件与备份</h1><p>选择资料存放的位置，或保存一份可独立查看的文件。</p></div>
    <span class="status-tag">${icon("lock", 15)} 本地文件</span>
  </div>
  <div class="file-layout">
    <section class="panel">
      <div class="panel-header"><div><h2>${icon("folder",19)}资料库位置</h2><p>每个分类一个子文件夹，每条记忆一个独立的 JSON 文件。</p></div></div>
      <div class="file-body">
        <div class="path-box">${glyph("file", 0)}<div><strong>当前资料库目录</strong><code>${h(config.vaultPath)}</code></div></div>
        <div class="file-actions">
          <button class="button secondary small" type="button" data-action="copy-path">${icon("copy", 15)} 复制路径</button>
          <button class="button secondary small" type="button" data-action="reveal">${icon("folder", 15)} 打开资料库文件夹</button>
        </div>
        <form id="location-form" class="location-form" autocomplete="off">
          <label for="vault-path">自定义文件夹路径</label>
          <input id="vault-path" type="text" name="path" required maxlength="1000" placeholder="例如 D:/个人资料/我的记忆" spellcheck="false">
          <p>填写本机非同步目录里的完整路径。另存时会保留原目录。</p>
          <div class="file-actions">
            <button class="button primary small" type="submit" name="mode" value="copy" ${storageError ? "disabled" : ""}>另存并切换</button>
            <button class="button secondary small" type="submit" name="mode" value="open">打开已有资料库</button>
          </div>
        </form>
      </div>
    </section>
    <section class="panel">
      <div class="panel-header"><div><h2>${icon("archive",19)}导入与导出</h2><p>备份、合并资料，也能在知匣之外阅读。</p></div></div>
      <div class="file-body transfer-list">
        <div class="transfer-row">${glyph("upload", 1)}<div><strong>导入 JSON</strong><p>导入单条记忆或合并知匣备份，跳过重复资料。新导入的资料默认关闭 AI 授权。</p></div>
          <button class="button secondary small" type="button" data-action="choose-import" ${storageError ? "disabled" : ""}>选择文件</button>
          <input id="import-file" type="file" accept=".json,application/json" hidden>
        </div>
        <div class="transfer-row">${glyph("download", 0)}<div><strong>导出 JSON</strong><p>保留全部字段，可用文本编辑器查看，也可重新导入。</p></div>
          <button class="button secondary small" type="button" data-action="export" data-format="json" ${storageError ? "disabled" : ""}>导出 JSON</button>
        </div>
        <div class="transfer-row">${glyph("book", 2)}<div><strong>导出 Markdown</strong><p>按记忆整理为可阅读的文档，可用记事本或 Markdown 编辑器打开。</p></div>
          <button class="button secondary small" type="button" data-action="export" data-format="md" ${storageError ? "disabled" : ""}>导出 Markdown</button>
        </div>
      </div>
    </section>
  </div>
  <div id="file-feedback" tabindex="-1" class="file-feedback${fileFeedback?.error ? " is-error" : ""}" role="status" ${fileFeedback ? "" : "hidden"}>${h(fileFeedback?.message)}</div>`;
}

function render() {
  const current = route();
  const items = visibleRecords();
  const groups = groupRecords(items);
  const state = network?.snapshot();
  network?.destroy();
  network = undefined;
  renderShell(current);
  if (loadError) {
    main.innerHTML = `<div class="state-card"><h1>暂时无法打开知匣</h1><p>${h(loadError)}</p><button type="button" class="button primary" data-action="reload">${icon("refresh", 16)} 重试</button></div>`;
  } else if (current.page === "files") {
    main.innerHTML = filesPage();
  } else if (current.page === "profile") {
    main.innerHTML = homePage(records);
    drawCover($("#profile-art"));
  } else if (current.page === "awards") {
    main.innerHTML = awardsPage(records);
    for (const [name,value] of Object.entries(awardFilter)) {
      if (name==="level") continue;
      const input = $("#award-"+name);
      input.value = value;
      if (input.selectedIndex === -1) input.selectedIndex = 0;
    }
    updateAwards();
  } else if (current.page === "compose") {
    profilePage(main, {
      records, api, h, icon, vaultId: config.vaultId, applyChanges,
      onSaved: async () => {
        setPreview(false);
        if (route().page==="compose") location.hash="#profile";
        notify("已保存到个人档案");
      }
    });
  } else if (current.page === "ai") {
    main.innerHTML = aiPage();
  } else if (current.page === "records") {
    main.innerHTML = recordsPage(groups, current);
    renderRecords();
  } else {
    network = mountNetwork(main, items, groups, {preview,empty:storageError ? "" : emptyRecords(),matches,state});
    if (locateOnOpen) network.locate(locateOnOpen);
  }
  locateOnOpen = undefined;
  if (storageError && !loadError) main.insertAdjacentHTML("afterbegin", `<div class="notice storage-notice">
    ${icon("info", 19)}<div><strong>资料库无法打开</strong><p>${h(storageError)}</p></div>
    ${current.page !== "files" ? '<a class="text-button" href="#files">文件与备份</a>' : ""}
  </div>`);
  main.setAttribute("aria-busy", "false");
}

function notify(message, symbol="check") {
  const toast = $("#toast");
  (recordDialog.open ? recordDialog : document.body).append(toast);
  toast.innerHTML = `${icon(symbol, 17)}<span>${h(message)}</span>`;
  toast.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("visible"), 3500);
}

function findRecord(id) {
  return records.find(record => record.id === id) || (preview ? demoRecords.find(record => record.id === id) : null);
}

const traces = `<svg class="dialog-traces" viewBox="0 0 250 100" fill="none" aria-hidden="true">
  <g stroke="currentColor" stroke-width=".85" opacity=".65">
    <path d="M-4 66C58 79 48 46 98 53S149 32 170 21S201 31 220-4M92 53Q122 53 140 77T218 95M125 56Q148 54 169 70T260 57M168 71Q194 82 211 44T267 27M168 21Q149 34 127 15T80-7M140 77Q128 94 99 105"/>
    <path d="M0 28Q69 8 91 40T170 21M136 37Q137 78 207 75T251 107" stroke-dasharray="2 3"/>
    <circle cx="170" cy="21" r="8"/><circle cx="140" cy="77" r="6"/>
  </g>
  <g fill="currentColor">
    <circle cx="170" cy="21" r="3.4"/><circle cx="140" cy="77" r="2.8"/><circle cx="122" cy="55" r="2.7"/>
    <circle cx="70" cy="55" r="2"/><circle cx="211" cy="44" r="2"/><circle cx="193" cy="19" r="1.7"/>
    <circle cx="169" cy="70" r="1.8"/><circle cx="126" cy="14" r="1.8"/>
  </g>
</svg>`;

function dialogHeader(title, description = "", symbol = "file", record = null) {
  const meta = record ? `<div class="detail-meta"><span>${h(record.category)}</span>
    ${record.id.startsWith("sample-")?"示例资料":accessBadge(record.aiRead)}</div>` :
    description ? `<p>${h(description)}</p>` : "";
  return `<header class="dialog-header">
    ${record && title.length<=10 ? traces : ""}
    ${record && recordTrail.length?`<button class="icon-button record-back" type="button" data-action="previous-record" aria-label="返回上一条资料" title="返回上一条资料">${icon("arrow",18)}</button>`:""}
    <span class="dialog-symbol">${icon(symbol,record?25:21)}</span>
    <div class="dialog-titles"><h2 id="dialog-title">${h(title)}</h2>${meta}</div>
    <button type="button" class="icon-button dialog-close" aria-label="关闭" data-action="close-record">${icon("close",19)}</button></header>`;
}

const formSnapshot = form => JSON.stringify([...new FormData(form)]);

function releaseDialog() {
  if (recordDialog.contains($("#toast"))) {
    const toast = $("#toast");
    toast.classList.remove("visible");
    document.body.append(toast);
  }
  recordDialog.replaceChildren();
  originalForm = undefined;
}

function openRecord(content) {
  releaseDialog();
  recordDialog.innerHTML = content;
  const editor = recordDialog.querySelector("#record-form,#profile-form");
  if (editor) originalForm = formSnapshot(editor);
  recordDialog.setAttribute("closedby",recordDialog.querySelector("form")?"closerequest":"any");
  if (!recordDialog.open) recordDialog.showModal();
  (recordDialog.querySelector("[autofocus]") || recordDialog.querySelector(".dialog-close")).focus({preventScroll:true});
}

function exitRecord(goBack=false) {
  const editor = recordDialog.querySelector("#record-form,#profile-form");
  const finish = () => {
    if (goBack && openedRecordId) viewRecord(findRecord(openedRecordId));
    else if (goBack) showTemplates();
    else recordDialog.close();
  };
  if (editor && originalForm!==formSnapshot(editor)) {
    discardDialog.returnValue = "";
    discardDialog.addEventListener("close", () => {
      if (discardDialog.returnValue==="discard" && recordDialog.contains(editor)) finish();
    }, {once:true});
    discardDialog.showModal();
  } else finish();
}

recordDialog.addEventListener("cancel",event=>{
  event.preventDefault();
  exitRecord(Boolean(recordDialog.querySelector(".confirm-copy")));
});
recordDialog.addEventListener("close",()=>{
  if (recordDialog.open) return;
  releaseDialog();
  recordTrail.length = 0;
  openedRecordId = null;
});

function showTemplates() {
  openedRecordId = null;
  openRecord(dialogHeader("添加资料","选择模板，或自由设置字段","plus") + templatePicker());
}

function viewRecord(record, fromRelated=false) {
  if (!record) return;
  if (searchDialog.open) searchDialog.close();
  if (!recordDialog.open) recordTrail.length = 0;
  if (fromRelated) {
    recordTrail.push(openedRecordId);
    if (recordTrail.length>40) recordTrail.shift();
  }
  openedRecordId = record.id;
  const isDemo = record.id.startsWith("sample-");
  const { icon: categoryIcon } = categoryInfo(record.category);
  openRecord(`
    ${dialogHeader(record.title,"",record.glyph || categoryIcon,record)}
    <div class="dialog-body record-details">
      ${fieldDetails(record)}
      <div class="detail-info">
        ${record.tags.length ? `<div class="tag-row" aria-label="标签">${record.tags.map(tag => `<span>${icon("tag",12)}${h(tag)}</span>`).join("")}</div>` : ""}
        <time datetime="${h(record.updatedAt)}">${icon("clock",13)}更新于 ${fullDateFormat.format(new Date(record.updatedAt))}</time>
      </div>
      ${relatedMemories(record)}
    </div>
    <footer class="dialog-footer">
      ${isDemo ? "" : `<button class="button danger-plain" type="button" aria-label="删除" data-action="confirm-delete">${icon("trash",17)}<span>删除</span></button>`}
      <button class="button secondary" type="button" data-action="locate-record">${icon("scan",17)} 脑图定位</button>
      ${isDemo ? "" : `<button class="button primary" type="button" data-action="edit">${icon("edit",17)} 编辑记忆</button>`}
    </footer>`);
}

function toggleValue(button) {
  const row = button.closest("[data-field]");
  const field = detailFields(findRecord(openedRecordId)).find(item=>item.key===row.dataset.field);
  const show = !row.classList.toggle("concealed");
  row.querySelector(".field-text").textContent = show ? field.value : maskedText;
  button.setAttribute("aria-pressed",String(show));
  button.setAttribute("aria-label",(show?"隐藏":"显示")+field.label);
  button.title = show ? "隐藏内容" : "显示内容";
  button.innerHTML = icon(show?"hidden":"eye",18);
  const copy = row.querySelector('[data-action="copy-value"]');
  copy.disabled = !show;
  copy.title = show ? "复制到系统剪贴板" : "显示后可复制";
}

async function copyValue(button) {
  const row = button.closest("[data-field]");
  if (row.classList.contains("concealed")) return;
  try {
    await navigator.clipboard.writeText(row.querySelector(".field-text").textContent);
    if (recordDialog.contains(row)) notify("已复制到剪贴板");
  } catch {
    if (recordDialog.contains(row)) notify("无法访问剪贴板，请手动选中内容复制","info");
  }
}

function fieldRow(field = {}) {
  return `<div class="field-row">
    <input name="field-label" aria-label="字段名称" placeholder="字段名称" maxlength="40" required value="${h(field.label)}">
    <input name="field-value" aria-label="字段内容" placeholder="字段内容" maxlength="400" required value="${h(field.value)}">
    <button type="button" class="icon-button" aria-label="移除该字段" data-action="remove-field">${icon("close", 17)}</button>
  </div>`;
}

function editRecord(record, defaultCategory, template) {
  openedRecordId = record?.id;
  const protect = record && isSensitive(record);
  const fromPicker = recordDialog.open && recordDialog.querySelector(".template-grid");
  const presets = templates.filter(item=>item.labels);
  const preset = template || presets.find(item=>item.title===record?.category);
  const categories = [...new Set([...presets, ...categoryCatalog, ...groupRecords(records)].map(item=>item.labels ? item.title : item.name))];
  const options = categories.map(category => `<option value="${h(category)}"></option>`).join("");
  const extra = [...(record?.fields || [])];
  // Match one occurrence only, retaining any duplicate or custom fields.
  const common = (preset?.labels || []).map((label,index)=>{
    const match = extra.findIndex(item=>item.label===label);
    const value = match<0 ? "" : extra.splice(match,1)[0].value;
    const primary = index===0 && template;
    return `<label>${h(label)}${primary?" *":""}
      <input name="field-label" type="hidden" value="${h(label)}">
      <input name="field-value" value="${h(value)}" maxlength="${primary?80:400}" ${primary?"required autofocus":""}
        ${label==="级别"?'list="award-levels"':""} placeholder="${label.includes("时间")?"例如 2025.11":"填写"+h(label)}"></label>`;
  }).join("");
  openRecord(`
    ${dialogHeader(record ? "编辑资料" : template ? "添加"+template.title : "自定义资料",protect?"点入隐私字段查看内容，移开焦点后隐藏":"",record?"edit":preset?.symbol || "file")}
    <form id="record-form" autocomplete="off" ${preset?'data-template="true"':""}>
      <div class="dialog-body form-body">
        ${template ? `<input type="hidden" name="category" value="${h(template.title)}">` : `
        <div class="form-grid">
          <label>标题<input name="title" required maxlength="80" value="${h(record?.title)}" placeholder="例如，个人简介" autofocus></label>
          <label>分类<input name="category" list="category-options" required maxlength="24" value="${h(record?.category ?? (defaultCategory || route().category || categoryCatalog[0].name))}" placeholder="选择或输入分类"><datalist id="category-options">${options}</datalist></label>
        </div>
        <label>摘要<input name="summary" maxlength="200" value="${h(record?.summary)}" placeholder="简要描述这项资料"></label>`}
        ${preset ? `<div class="template-fields">${common}</div>
          <datalist id="award-levels"><option>国家级</option><option>省级</option><option>校级</option></datalist>` : ""}
        <div class="field-editor">
          <div class="field-editor-header"><h3>自定义字段</h3><button class="text-button" type="button" data-action="add-field">${icon("plus", 16)} 添加字段</button></div>
          <div id="fields">${extra.map(fieldRow).join("")}</div>
        </div>
        <label>备注<textarea name="notes" rows="3" maxlength="8000" placeholder="输入 [[资料标题]] 建立双向链接">${h(record?.notes)}</textarea></label>
        <label>标签<input name="tags" maxlength="320" value="${h(record?.tags.join("，"))}" placeholder="用逗号分隔"></label>
        <label class="permission-control"><span>允许本地 AI 读取<small>开启后，AI 可通过 MCP 读取这项资料的全部内容。</small></span>
          <input type="checkbox" role="switch" name="aiRead" ${record?.aiRead ? "checked" : ""}></label>
        <p id="form-error" class="form-error" role="alert" hidden></p>
      </div>
      <footer class="dialog-footer"><button class="button secondary" type="button" data-action="${record || fromPicker?"cancel-edit":"close-record"}">取消</button><button class="button primary" type="submit">${icon("check",17)} 保存记忆</button></footer>
    </form>`);
  if (protect) {
    const editor = $("#record-form");
    editor.querySelectorAll('[name="summary"],[name="notes"]').forEach(input=>input.classList.add("private-value"));
    editor.querySelectorAll('[name="field-value"]').forEach(input=>{
      if (isPrivateField(record,input.previousElementSibling.value)) input.classList.add("private-value");
    });
  }
}

function confirmDelete(record) {
  if (!record) return;
  openRecord(`${dialogHeader("删除这条记忆？","","trash")}
    <div class="dialog-body"><p class="confirm-copy">「${h(record.title)}」将从本机资料库中删除，删除后无法撤销。</p><p id="form-error" class="form-error" role="alert" hidden></p></div>
    <footer class="dialog-footer"><button class="button secondary" type="button" data-action="cancel-edit" autofocus>取消</button><button class="button danger" type="button" data-action="delete">${icon("trash",16)} 删除记忆</button></footer>`);
}

function formError(message) {
  const element = recordDialog.querySelector("#form-error");
  if (!element) return;
  element.textContent = message;
  element.hidden = false;
  element.scrollIntoView({block:"nearest"});
}

async function saveForm(form) {
  const submit = form.querySelector('[type="submit"]');
  const editId = openedRecordId;
  submit.disabled = true;
  try {
    const values = new FormData(form);
    const fieldValues = values.getAll("field-value");
    const body = {
      title: values.get("title"),
      category: values.get("category"),
      summary: values.get("summary"),
      notes: values.get("notes"),
      tags: values.get("tags").split(/[,，]/).map(tag => tag.trim()).filter(Boolean),
      aiRead: values.has("aiRead"),
      expectedUpdatedAt: records.find(record => record.id === editId)?.updatedAt,
      fields: values.getAll("field-label").map((label, index) => ({ label, value: fieldValues[index] }))
    };
    if (form.dataset.template) {
      body.fields = body.fields.filter(entry=>entry.value.trim());
      const original = records.find(item=>item.id===editId);
      const labels = templates.find(item=>item.title===(original?.category || body.category)).labels;
      const summarise = fields => labels.slice(1).filter(label=>label!=="来源" && label!=="链接")
        .map(label=>fields.find(entry=>entry.label===label)?.value.trim()).filter(Boolean)
        .slice(0,3).join(" · ").slice(0,200);
      if (!original || (body.title===original.title && body.title===original.fields[0]?.value && fieldValues[0].trim())) {
        body.title = fieldValues[0].trim().slice(0,80);
      }
      if (!original || (body.summary===original.summary && body.summary===summarise(original.fields))) {
        body.summary = summarise(body.fields);
      }
    }
    const { record } = await api(editId ? `records/${editId}` : "records", { method: editId ? "PUT" : "POST", body });
    records = [record, ...records.filter(item => item.id !== record.id)];
    setPreview(false);
    render();
    if (recordDialog.contains(form)) viewRecord(record);
    notify(editId ? "已更新记忆" : "已保存到本机");
  } catch (error) {
    if (recordDialog.contains(form)) formError(error.message);
  } finally {
    submit.disabled = false;
  }
}

async function deleteOpened(button) {
  const id = openedRecordId;
  button.disabled = true;
  try {
    const expected = records.find(record => record.id === id)?.updatedAt;
    await api(`records/${id}`, { method: "DELETE", headers: expected ? { "X-Zhixia-Updated-At": expected } : {} });
    records = records.filter(record => record.id !== id);
    if (recordDialog.contains(button)) recordDialog.close();
    render();
    notify("已删除记忆");
  } catch (error) {
    if (recordDialog.contains(button)) formError(error.message);
  } finally {
    button.disabled = false;
  }
}

function updateSearch() {
  const results = visibleRecords().filter(record => matches(record, $("#global-search").value)).slice(0, 12);
  $("#search-results").innerHTML = results.length
    ? results.map(recordRow).join("")
    : '<p class="search-empty">没有找到匹配的资料。</p>';
}

function openSearch() {
  searchDialog.innerHTML = `<div class="search-dialog-heading">
    <h2 id="search-title" class="sr-only">搜索资料</h2>
    ${icon("search")}<input id="global-search" type="search" autocomplete="off" aria-label="搜索资料" placeholder="搜索标题、标签或字段" autofocus>
    <button type="button" class="icon-button" aria-label="关闭搜索" data-action="close-search">${icon("close", 19)}</button>
  </div><div id="search-results" class="record-list" aria-live="polite"></div>`;
  updateSearch();
  if (!searchDialog.open) searchDialog.showModal();
  $("#global-search").focus();
}

function setPreview(active) {
  preview = active;
  try {
    localStorage.setItem("zhixia-preview", active ? "on" : "off");
  } catch {
    // The preference is optional when browser storage is unavailable.
  }
}

async function start() {
  try {
    config = await api("config");
    try {
      records = (await api("records")).records;
    } catch (error) {
      storageError = error.message;
    }
    let previewPreference;
    try { previewPreference = localStorage.getItem("zhixia-preview"); } catch {}
    preview = !storageError && records.length === 0 && previewPreference === "on";
  } catch (error) {
    loadError = error.message;
  }
  render();
}

function showFileFeedback(message, error = false) {
  fileFeedback = { message, error };
  const element = $("#file-feedback");
  if (!element) return;
  element.hidden = false;
  element.textContent = message;
  element.classList.toggle("is-error", error);
}

async function changeLocation(form, submitter) {
  if (form.getAttribute("aria-busy")) return;
  form.setAttribute("aria-busy", "true");
  const buttons = [...form.querySelectorAll("button:not(:disabled)")];
  for (const button of buttons) button.disabled = true;
  try {
    const path = new FormData(form).get("path");
    const mode = submitter?.value || "copy";
    const data = await api("storage", { method: "PUT", body: { path, mode } });
    config.vaultPath = data.vaultPath;
    config.vaultId = data.vaultId;
    records = data.records;

    selectedIds.clear();
    recordFilter = "";
    accessFilter = "";
    awardFilter = {};
    selectedCategory = "";
    storageError = "";
    setPreview(false);
    showFileFeedback(mode === "open" ? "已打开所选资料库。" : "已切换到新位置，原目录仍在原处。");
    render();
    $("#file-feedback")?.focus();
  } catch (error) {
    showFileFeedback(error.message, true);
  } finally {
    form.removeAttribute("aria-busy");
    for (const button of buttons) button.disabled = false;
  }
}

async function importFile(input) {
  const file = input.files[0];
  if (!file) return;
  input.value = "";
  if (file.size > 32 * 1024 * 1024) return showFileFeedback("请选择不超过 32 MB 的 JSON 文件。", true);
  try {
    let body;
    try {
      body = JSON.parse((await file.text()).replace(/^\uFEFF/, ""));
    } catch {
      throw new Error("无法读取此文件。请选择知匣导出的 JSON 文件。");
    }
    const { added, skipped } = await api("import", { method: "POST", body });
    records = (await api("records")).records;
    if (records.length) setPreview(false);
    showFileFeedback(`已导入 ${added} 条记忆，跳过 ${skipped} 条重复记忆。`);
    render();
    $("#file-feedback")?.focus();
  } catch (error) {
    showFileFeedback(error.message, true);
  }
}

async function downloadVault(type) {
  try {
    const response = await request(`export/${type}`);
    const url = URL.createObjectURL(await response.blob());
    const link = Object.assign(document.createElement("a"), { href: url, download: `知匣.${type}` });
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showFileFeedback(type === "json" ? "已生成 JSON 备份。" : "已生成 Markdown 文档。");
  } catch (error) {
    showFileFeedback(error.message, true);
  }
}

document.addEventListener("click", async event => {
  if (event.target.closest(".skip-link")) {
    event.preventDefault();
    main.focus();
    return;
  }
  const target = event.target.closest("[data-action]");
  if (!target) return;
  if (!config && !["reload","menu","theme"].includes(target.dataset.action)) return;
  if (network && target.matches("#rail .category")) {
    event.preventDefault();
    network.open(target.dataset.category);
    return;
  }
  switch (target.dataset.action) {

    case "theme":
      setTheme(target.dataset.palette);
      remember("theme",document.documentElement.dataset.theme);
      $("#theme-menu").hidePopover();
      $("#theme-switch").focus({preventScroll:true});
      break;
    case "layout":
      libraryView = target.dataset.layout;
      remember("layout",libraryView);
      renderRecords();
      break;
    case "access":
      accessFilter = target.dataset.access;
      renderRecords();
      break;
    case "menu":
      document.body.classList.toggle(matchMedia("(max-width: 900px)").matches ? "menu-open" : "rail-closed");
      break;
    case "create":
      if (storageError) location.hash = "#files";
      else showTemplates();
      break;
    case "compose":
      recordDialog.close();
      location.hash = "#compose";
      break;
    case "template":
      editRecord(null, "", templates[Number(target.dataset.index)]);
      break;
    case "edit-profile":
      showProfileEditor(target.dataset.scope,target.dataset.focus);
      break;
    case "reveal-field": {
      const label = target.dataset.label;
      const reveal = target.getAttribute("aria-pressed") !== "true";
      target.setAttribute("aria-pressed", String(reveal));
      target.setAttribute("aria-label", (reveal?"隐藏":"显示")+target.parentElement.querySelector("span").textContent);
      target.innerHTML = icon(reveal?"hidden":"eye",17);
      target.previousElementSibling.textContent = reveal ? profileValues(records)[label] : "••••••••";
      break;
    }
    case "awards":
      awardFilter = {level:target.dataset.level};
      location.hash = "#awards";
      break;
    case "filter-level": {
      awardFilter.level = awardFilter.level===target.dataset.level ? "" : target.dataset.level;
      updateAwards();
      break;
    }
    case "clear-awards":
      awardFilter = {};
      render();
      break;
    case "resume": chooseResume(); break;
    case "download-resume": {
      const url = URL.createObjectURL(new Blob([$(".resume-preview pre").textContent],{type:"application/json"}));
      Object.assign(document.createElement("a"), {href:url, download:"resume.json"}).click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
      recordDialog.close();
      break;
    }
    case "batch": showBatch(target.dataset.mode); break;
    case "clear-selection": selectedIds.clear(); renderRecords(); break;
    case "edit-row": editRecord(findRecord(target.dataset.id)); break;

    case "reload": location.reload(); break;
    case "all-records":
    case "category":
      event.preventDefault();
      openCategory(target.dataset.category || "");
      break;
    case "new":
      if (storageError) location.hash = "#files";
      else editRecord(null, target.dataset.category || "");
      break;
    case "view": viewRecord(findRecord(target.dataset.id),recordDialog.contains(target)); break;
    case "previous-record": viewRecord(findRecord(recordTrail.pop())); break;
    case "toggle-value": toggleValue(target); break;
    case "copy-value": await copyValue(target); break;
    case "locate-record":
      if (network) network.locate(openedRecordId);
      else {
        locateOnOpen = openedRecordId;
        location.hash = "#overview";
      }
      recordDialog.close();
      break;
    case "edit": editRecord(findRecord(openedRecordId)); break;
    case "confirm-delete": confirmDelete(findRecord(openedRecordId)); break;
    case "delete": await deleteOpened(target); break;
    case "cancel-edit": exitRecord(true); break;
    case "close-record": exitRecord(); break;
    case "search": network ? network.find() : openSearch(); break;
    case "close-search": searchDialog.close(); break;
    case "leave-preview": setPreview(false); render(); break;
    case "show-preview": setPreview(true); render(); break;
    case "add-field": {
      const fields = $("#fields");
      if (fields.children.length >= 20) { formError("最多添加 20 个字段。"); break; }
      fields.insertAdjacentHTML("beforeend", fieldRow());
      fields.lastElementChild.querySelector("input").focus();
      break;
    }
    case "remove-field":
      target.closest(".field-row").remove();
      recordDialog.querySelector('[data-action="add-field"]').focus();
      break;
    case "copy-config":
      try {
        await navigator.clipboard.writeText($("#mcp-config").textContent);
        notify("已复制 MCP 配置");
      } catch {
        const range = document.createRange();
        range.selectNodeContents($("#mcp-config"));
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        notify("已选中配置，可手动复制");
      }
      break;
    case "choose-import": $("#import-file").click(); break;
    case "export": await downloadVault(target.dataset.format); break;
    case "copy-path":
      try {
        await navigator.clipboard.writeText(config.vaultPath);
        showFileFeedback("已复制资料库路径。");
      } catch {
        showFileFeedback("无法访问剪贴板。可从「当前资料库目录」手动复制。", true);
      }
      break;
    case "reveal":
      try {
        await api("storage/reveal", { method: "POST" });
      } catch (error) {
        showFileFeedback(error.message, true);
      }
      break;
    case "manage-sharing":
      if (preview) setPreview(false);
      selectedCategory = "";
      accessFilter = target.dataset.access;
      recordFilter = "";
      break;
    case "reset-filters":
      openCategory("");
      break;
  }
});

document.addEventListener("submit", event => {
  if (["profile-form","batch-form"].includes(event.target.id)) {
    event.preventDefault();
    submitChanges(event.target);
  } else if (event.target.id === "record-form") {
    event.preventDefault();
    saveForm(event.target);
  } else if (event.target.id === "location-form") {
    event.preventDefault();
    changeLocation(event.target, event.submitter);
  }
});

document.addEventListener("input", event => {
  if (event.target.id === "award-query") updateAwards();
  if (event.target.id === "global-search") updateSearch();
  if (event.target.id === "record-filter") {
    recordFilter = event.target.value;
    renderRecords();
  }
});

document.addEventListener("change", event => {
  const input = event.target;
  if (input.matches(".award-tools select")) updateAwards();
  if (input.id==="sort-order") {
    sortOrder = input.value;
    renderRecords();
  }
  if (input.dataset.select || input.id==="select-all") {
    const boxes = input.id==="select-all" ? main.querySelectorAll("[data-select]") : [input];
    for (const box of boxes) {
      if (input.checked) selectedIds.add(box.dataset.select);
      else selectedIds.delete(box.dataset.select);
    }
    renderRecords();
    const focus = input.id==="select-all" ? $("#select-all") : [...main.querySelectorAll("[data-select]")].find(box=>box.dataset.select===input.dataset.select);
    focus?.focus({preventScroll:true});
  }
  if (event.target.id === "import-file") importFile(event.target);
  if (event.target.id === "category-filter") {
    selectedCategory = event.target.value;
    render();
    $("#category-filter").focus();
  }
});

document.addEventListener("keydown", event => {
  if ($("#theme-menu")?.matches(":popover-open")) return;
  if (event.key === "Escape") closeMenu();
  if (!event.defaultPrevented && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k" && config && !recordDialog.open) {
    event.preventDefault();
    openSearch();
  }
  if (event.key === "Enter" && event.target.id === "global-search") {
    event.preventDefault();
    $("#search-results .record-row")?.click();
  }
});

$("#rail").addEventListener("click",event=>{
  if (event.target.closest("a")) closeMenu();
  if (network && event.target.closest('a[href="#overview"]')) network.open();
});
window.addEventListener("hashchange", () => {
  selectedIds.clear();
  if (route().page!=="awards") awardFilter = {};
  window.scrollTo(0,0);

  if (config || loadError) render();
});
start();
