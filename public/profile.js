import { canonical, profileChanges, profileValues } from "./workspace.js";
const prompts = [
  "你希望别人怎么称呼你？现在主要做什么？",
  "最近最投入的一件事是什么？",
  "平时有哪些让你放松的爱好？",
  "接下来最想实现的目标是什么？"
];

let session;
function fresh(vaultId) {
  return {vaultId, mode:"paste", text:"", answers:[], question:prompts[0], draft:null, busy:false, error:""};
}

export function profilePage(main, {records, api, h, icon, vaultId, applyChanges, onSaved}) {
  if (session?.vaultId !== vaultId) session = fresh(vaultId);
  const state = session;
  const page = document.createElement("section");
  page.className = "profile-page";
  main.replaceChildren(page);
  const info = profileValues(records);
  const active = () => page.isConnected && session === state;

  function card() {
    return `<article class="identity">
      <div class="identity-top"><div class="monogram">${h(Array.from(info.姓名 || "我")[0])}</div>
        <div><h2>${h(info.姓名 || "我的档案")}</h2><span>${icon("lock",13)} 本地档案</span></div></div>
      <dl>${["性别","民族","生日","职业","身高","体重","网址"].filter(key=>info[key]).map(key=>
        `<div><dt>${key}</dt><dd>${h(info[key])}</dd></div>`).join("")}</dl>
      <a href="#profile" class="text-button">查看完整档案 ${icon("arrow",15)}</a></article>`;
  }

  function draftValues() {
    return Object.fromEntries(state.draft.fields.filter(item=>item.value.trim()).map(item=>[canonical(item.label),item.value.trim()]));
  }

  function syncOptions() {
    const rows = Object.entries(draftValues()).map(([label,value])=>{
      const [change] = profileChanges(records,{[label]:value});
      if (!change) return "";
      return `<label class="sync-option"><input type="checkbox" data-key="sync" value="${h(label)}" ${state.sync.has(label)?"checked":""}>
        <span>${info[label] ? "更新" : "新增"}${h(label)} · ${h(value)}${change.aiRead ? "（已授权 AI 读取）" : ""}</span></label>`;
    }).join("");
    return rows ? `<strong>同时写入我的档案</strong>${rows}` : "没有需要更新的档案字段";
  }

  function source() {
    if (state.mode === "paste") return state.text.trim();
    return [...state.answers.map(entry=>entry.answer),state.text.trim()].filter(Boolean).join("\n");
  }

  function draftEditor() {
    const draft = state.draft;
    return `<div class="draft">
      <h2>核对个人卡片</h2>
      <p>核对提取结果，选择是否更新已有档案。</p>
      <label>标题<input maxlength="80" data-key="title" value="${h(draft.title)}"></label>
      <label>分类<input maxlength="24" data-key="category" value="${h(draft.category)}"></label>
      <label>个人简介<textarea maxlength="200" rows="4" data-key="summary">${h(draft.summary)}</textarea></label>
      ${draft.fields.map(({label,value},index)=>`<div class="field-row">
        <input aria-label="字段名称" maxlength="40" data-index="${index}" data-key="label" value="${h(label)}">
        <input aria-label="字段内容" maxlength="400" data-index="${index}" data-key="value" value="${h(value)}">
        <button class="icon-button" aria-label="移除字段" data-step="remove" data-index="${index}">${icon("close",16)}</button></div>`).join("")}
      <button class="text-button" data-step="add" ${draft.fields.length>=20?"disabled":""}>＋ 添加字段</button>
      <div id="sync-hint">${syncOptions()}</div>
      <label class="sync-option"><input type="checkbox" data-key="original" ${state.original ? "checked" : ""}>自述中保留输入原文</label>
      <details><summary>查看原文</summary><p>${h(draft.notes)}</p></details>
      <div class="composer-actions"><button class="button secondary" data-step="back">返回修改</button>
      <button class="button primary" data-step="save">${icon("check",16)} 确认保存</button></div></div>`;
  }

  function composer() {
    const guided = state.mode === "guided";
    return `<div class="mode-tabs">
      <button data-step="paste" aria-pressed="${!guided}">${icon("edit",16)} 自由输入</button>
      <button data-step="guided" aria-pressed="${guided}">${icon("spark",16)} AI 提问</button>
    </div>
    ${guided ? state.answers.map(entry=>`<div class="exchange"><p>${h(entry.question)}</p><blockquote>${h(entry.answer)}</blockquote></div>`).join("") : ""}
    <h2>${guided ? h(state.question) : "用自己的话介绍一下你"}</h2>
    <textarea class="self-input" aria-label="自述内容" autocomplete="off" maxlength="3000" rows="${guided?4:8}" placeholder="${guided?"写下你的回答，也可以跳过这题。":"例如，我叫小林，是一名设计师，喜欢骑行和摄影，最近在学习法语。"}">${h(state.text)}</textarea>
    <div class="composer-actions">
      <span class="input-length">${state.text.length} / 3000</span>
      <button class="text-button" data-step="reset">清空</button>
      ${guided ? '<button class="text-button" data-step="skip">跳过</button><button class="button secondary" data-step="ask">问下一题</button>' : ""}
      <button class="button primary" data-step="summarize">${icon("spark",16)} 生成卡片</button>
    </div>
    ${state.error && source() ? '<button class="text-button" data-step="raw">用原文创建卡片</button>' : ""}`;
  }

  function draw() {
    page.innerHTML = `<div class="page-heading"><div><h1>AI 录入</h1><p>说说你的经历、兴趣，或最近正在做的事。</p></div>
      <button class="button secondary small" data-action="new">${icon("plus",16)} 手动填写</button></div>
      <div class="profile-columns">${card()}<section class="composer">
      <div class="local-ai">${icon("spark",18)} 本地 AI <span>Gemma 3 · 1B</span></div>
      <fieldset ${state.busy ? "disabled":""}>${state.draft?draftEditor():composer()}</fieldset>
      <p role="status" class="profile-status">${state.busy ? "正在处理，请稍候…" : h(state.error)}</p>
      <p class="privacy-copy">${icon("lock",13)} 模型只读取本次输入。保存后默认仅自己可见。</p>
      </section></div>`;
  }

  page.oninput = event => {
    const {key,index} = event.target.dataset;
    if (event.target.matches(".self-input")) {
      state.text = event.target.value;
      page.querySelector(".input-length").textContent = state.text.length+" / 3000";
    }
    else if (key === "sync") {
      if (event.target.checked) state.sync.add(event.target.value);
      else state.sync.delete(event.target.value);
    } else if (key === "original") state.original = event.target.checked;
    else if (key && state.draft) {
      const target = index === undefined ? state.draft : state.draft.fields[Number(index)];
      if (index !== undefined) state.sync.delete(canonical(target.label));
      target[key] = event.target.value;
      if (index !== undefined) {
        state.sync.delete(canonical(target.label));
        page.querySelector("#sync-hint").innerHTML = syncOptions();
      }
    }
  };

  page.onclick = async event => {
    const button = event.target.closest("[data-step]");
    if (!button || state.busy) return;
    const step = button.dataset.step;
    state.error = "";
    try {
      if (step === "guided" || step === "paste") {
        if (step === "paste") {
          state.text = source();
          state.answers = [];
        }
        state.mode = step;
      } else if (step === "reset") {
        Object.assign(state, fresh(vaultId), {mode:state.mode});
      } else if (step === "back") state.draft = null;
      else if (step === "remove") {
        const [removed] = state.draft.fields.splice(Number(button.dataset.index),1);
        state.sync.delete(canonical(removed.label));
      }
      else if (step === "add") state.draft.fields.push({label:"",value:""});
      else if (step === "skip") state.question = prompts[(prompts.indexOf(state.question)+1)%prompts.length];
      else if (step === "save") {
        const draft = state.draft;
        if (!draft.title.trim() || !draft.category.trim() || !draft.summary.trim()) throw Error("请补全标题、分类和个人简介。");
        state.busy = true;
        draw();
        const note = {...draft,notes:state.original ? draft.notes : "",tags:["个人自述"]};
        delete note.id;
        const selected = Object.entries(draftValues()).filter(([label])=>state.sync.has(label));
        const changes = profileChanges(records,Object.fromEntries(selected));
        await applyChanges([...changes,note]);
        if (session !== state) return;
        session = fresh(vaultId);
        await onSaved();
        return;
      } else {
        const text = source();
        if (!text || (step==="ask" && !state.text.trim())) throw Error("请先写几句话。");
        if (text.length>3000) throw Error("本次输入已超过 3000 字，请切换到自由输入并精简。");
        state.busy = true;
        draw();
        const answer = step === "raw" ? {summary:text.slice(0,200),fields:[]} :
          await api("assist",{method:"POST",body:{text,mode:step==="ask"?"question":"summary"}});
        if (step==="ask") {
          state.answers.push({question:state.question,answer:state.text.trim()});
          state.text = "";
          state.question = answer.question;
        } else {
          const now = new Date().toISOString();
          state.sync = new Set();
          state.original = true;
          state.draft = {title:"个人自述 · "+now.slice(0,10),category:"个人档案",
            summary:answer.summary,fields:answer.fields,notes:text,tags:["个人卡片"],aiRead:false,createdAt:now,updatedAt:now};
        }
      }
    } catch(error) {
      state.error = error.message;
    } finally {
      state.busy = false;
      if (active()) {
        draw();
        page.querySelector(".self-input, [data-key=title]")?.focus({preventScroll:true});
      } else if (location.hash === "#compose" && session === state) {
        window.dispatchEvent(new Event("hashchange"));
      }
    }
  };
  draw();
}
