import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { InputError } from "./db.mjs";

const address = "127.0.0.1:44317";
const model = "gemma3:1b";
let child;
let starting;

async function startLocalModel() {
  const folders = [join(homedir(), ".ollama", "models")];
  if (process.env.OLLAMA_MODELS) folders.unshift(process.env.OLLAMA_MODELS, join(process.env.OLLAMA_MODELS,"models"));
  const models = folders.find(folder => existsSync(join(folder,"manifests","registry.ollama.ai","library","gemma3","1b")));
  if (!models) throw new InputError("未找到本地 gemma3:1b 模型。可以先用逐题填写。");
  const server = spawn("ollama", ["serve"], {
    env: {...process.env, OLLAMA_HOST:address, OLLAMA_MODELS:models, OLLAMA_NO_CLOUD:"1", OLLAMA_KEEP_ALIVE:"3m"},
    windowsHide:true, stdio:"ignore"
  });
  child = server;
  let failed = false;
  server.on("error", () => { failed = true; });
  server.on("exit", () => { failed = true; if (child === server) child = undefined; });
  for (let i=0; i<50 && !failed; i++) {
    await delay(200);
    try {
      const response = await fetch("http://" + address + "/api/tags", {redirect:"error", signal:AbortSignal.timeout(500)});
      const data = await response.json();
      if (data.models.some(entry => entry.name === model && !entry.remote_host && !entry.remote_model)) {
        await delay(200);
        if (!failed) return;
      }
    } catch { /* Wait for the local process to start listening. */ }
  }
  server.kill();
  child = undefined;
  throw new InputError("本机模型启动失败，请检查 Ollama 和本地模型，或使用逐题填写。");
}

process.once("exit", () => child?.kill());
export async function assist(input) {
  if (typeof input?.text !== "string" || !input.text.trim() || input.text.length > 3000) {
    throw new InputError("请输入 1 至 3000 字的自述。");
  }
  if (!child && !starting) starting = startLocalModel().finally(() => { starting = undefined; });
  await starting;
  const question = input.mode === "question";
  const schema = question ? {
    type:"object",properties:{question:{type:"string"}},required:["question"]
  } : {
    type:"object",properties:{
      summary:{type:"string"},
      facts:{type:"array",maxItems:10,items:{type:"object",properties:{
        label:{type:"string"},value:{type:"string"}
      },required:["label","value"]}}
    },required:["summary","facts"]
  };
  const instruction = question
    ? "你是个人访谈助手。根据用户的自述，用中文问一个简短、具体、友好的后续问题，了解兴趣、经历或目标。不要重复已知内容，不问联系方式、证件或地址。仅输出一个问题。"
    : "你是中文个人档案整理助手。用第一人称写一句简洁中文自我介绍，忠于原文，不添加事实。提取具体资料，label 用简短中文字段名，value 必须逐字摘抄原文。每项事实单独列出。不可猜测。只返回规定 JSON。";
  try {
    const result = await fetch("http://"+address+"/api/chat", {
      method:"POST",redirect:"error",signal:AbortSignal.timeout(90000),
      headers:{"Content-Type":"application/json"},
      body:JSON.stringify({model,stream:false,format:schema,
        messages:[{role:"system",content:instruction},{role:"user",content:input.text}],
        options:{temperature:0,num_ctx:8192,num_predict:question?120:1000}})
    });
    if (!result.ok) throw Error();
    const answer = JSON.parse((await result.json()).message.content);
    if (question) {
      const next = answer.question?.trim().split(/[？?]/)[0];
      if (!next || next.length>100 || /身份证|电话|地址|住址|密码|银行卡|邮箱|手机号/.test(next)) throw Error();
      return {question:next+"？"};
    }
    const fields = [];
    for (const fact of answer.facts) {
      const label = fact.label.trim();
      const value = fact.value.trim();
      if (label && label.length<=40 && value && value.length<=400 && input.text.includes(value) &&
          !fields.some(field=>field.value===value)) fields.push({label,value});
    }
    const summary = answer.summary.trim().slice(0,200);
    if (!summary) throw Error();
    return {summary,fields};
  } catch {
    throw new InputError("本地模型未能完成整理，请重试或直接使用原文。");
  }
}
