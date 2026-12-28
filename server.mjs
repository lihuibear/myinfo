import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";

import { fileURLToPath } from "node:url";
import { InputError } from "./db.mjs";
import { assist } from "./assistant.mjs";
import { saveBatch } from "./vault.mjs";
import { activePath, deleteMemory, describeVault, exportVault, fileLimit, importVault, initializeVault, readVaultRecords, saveMemory, selectVault, storageRoot, VaultError } from "./vault.mjs";

const port = Number(process.env.ZHIXIA_PORT || 4317);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("ZHIXIA_PORT 无效。");

const host = "127.0.0.1";
const origin = `http://${host}:${port}`;
initializeVault();
const mcpConfig = {
  mcpServers: {
    zhixia: {
      command: process.execPath,
      args: [fileURLToPath(new URL("./mcp.mjs", import.meta.url))],
      env: { ZHIXIA_HOME: storageRoot }
    }
  }
};
const assets = new Map([
  ["/", ["index.html", "text/html"]],
  ["/styles.css", ["styles.css", "text/css"]],
  ["/app.js", ["app.js", "text/javascript"]],
  ["/profile.js", ["profile.js", "text/javascript"]],
  ["/profile.css", ["profile.css", "text/css"]],
  ["/workspace.js", ["workspace.js", "text/javascript"]],
  ["/workspace.css", ["workspace.css", "text/css"]],
  ["/network.css", ["network.css", "text/css"]],
  ["/network.js", ["network.js", "text/javascript"]],
  ["/cortex.js", ["cortex.js", "text/javascript"]],
  ["/neurons.js", ["neurons.js", "text/javascript"]],
  ["/brain.bin", ["brain.bin", "application/octet-stream"]],
  ["/mountains.webp", ["mountains.webp", "image/webp"]],
  ["/icons.js", ["icons.js", "text/javascript"]],
  ["/demo.js", ["demo.js", "text/javascript"]],
  ["/icon.svg", ["icon.svg", "image/svg+xml"]]
]);

function sendJson(res, status, data) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(data));
}

async function readJson(req, limit = 128 * 1024) {
  if (req.headers["content-type"]?.split(";")[0] !== "application/json") {
    throw new InputError("请求格式不正确。");
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > limit) {
      req.resume();
      throw new InputError("资料超出大小限制。");
    }
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8").replace(/^\uFEFF/, ""));
  } catch {
    throw new InputError("无法读取资料。");
  }
}

function verifyActiveVault(req) {
  const expected = req.headers["x-zhixia-vault"];
  if (expected && expected !== describeVault().vaultId) {
    throw new VaultError("资料文件已在另一个窗口切换。请刷新页面后再操作。", 409);
  }
}

async function handleApi(req, res, path) {
  const fetchSite = req.headers["sec-fetch-site"];
  if (req.headers["x-zhixia"] !== "workspace" ||
      (req.headers.origin && req.headers.origin !== origin) ||
      (fetchSite && fetchSite !== "same-origin")) {
    return sendJson(res, 403, { error: "请通过本机工作区访问。" });
  }
  const { method } = req;
  if (path === "/api/batch" && method === "POST") {
    const input = await readJson(req, fileLimit);
    verifyActiveVault(req);
    return sendJson(res, 200, { saved: saveBatch(input?.records) });
  }
  if (path === "/api/assist" && method === "POST") {
    const input = await readJson(req);
    verifyActiveVault(req);
    return sendJson(res, 200, await assist(input));
  }
  if (path === "/api/config" && method === "GET") return sendJson(res, 200, { mcpConfig, ...describeVault() });
  if (path === "/api/storage" && method === "PUT") {
    const input = await readJson(req);
    verifyActiveVault(req);
    selectVault(input?.path, input?.mode);
    return sendJson(res, 200, { ...describeVault(), records: readVaultRecords() });
  }
  if (path === "/api/storage/reveal" && method === "POST") {
    verifyActiveVault(req);
    const folder = activePath();
    const openCommand = process.platform === "win32" ? "explorer.exe" : process.platform === "darwin" ? "open" : "xdg-open";
    await launch(openCommand, [folder]);
    return sendJson(res, 200, { opened: true });
  }
  if (path === "/api/import" && method === "POST") {
    const document = await readJson(req, fileLimit);
    verifyActiveVault(req);
    return sendJson(res, 200, importVault(document));
  }
  if ((path === "/api/export/json" || path === "/api/export/md") && method === "GET") {
    verifyActiveVault(req);
    const type = path.split("/").at(-1);
    const content = exportVault(type);
    res.writeHead(200, {
      "Content-Type": type === "json" ? "application/json; charset=utf-8" : "text/markdown; charset=utf-8",
      "Content-Disposition": `attachment; filename="zhixia.${type}"`
    });
    return res.end(content);
  }
  if (path === "/api/records") {
    if (method === "GET") {
      verifyActiveVault(req);
      return sendJson(res, 200, { records: readVaultRecords() });
    }
    if (method === "POST") {
      const input = await readJson(req);
      verifyActiveVault(req);
      return sendJson(res, 201, { record: saveMemory(input) });
    }
  }
  const id = /^\/api\/records\/([a-f0-9-]{36})$/.exec(path)?.[1];
  if (id && method === "PUT") {
    const input = await readJson(req);
    verifyActiveVault(req);
    const record = saveMemory(input, id);
    if (record) return sendJson(res, 200, { record });
  }
  if (id && method === "DELETE") {
    verifyActiveVault(req);
    if (deleteMemory(id, req.headers["x-zhixia-updated-at"])) {
      res.writeHead(204).end();
      return;
    }
  }
  sendJson(res, 404, { error: "找不到这项资料或操作。" });
}

function launch(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: "ignore", windowsHide: true });
    child.once("spawn", resolve);
    child.once("error", reject);
    child.unref();
  });
}

const server = createServer(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  res.setHeader("Content-Security-Policy",
    "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
  if (req.headers.host !== `${host}:${port}` || !req.url?.startsWith("/")) {
    return sendJson(res, 403, { error: "请使用本地主机地址。" });
  }
  try {
    const path = new URL(req.url, origin).pathname;
    if (path.startsWith("/api/")) return await handleApi(req, res, path);
    const asset = assets.get(path);
    if (req.method === "GET" && asset) {
      const [file, type] = asset;
      const contents = await readFile(new URL(`./public/${file}`, import.meta.url));
      res.writeHead(200, { "Content-Type": type.startsWith("text/") ? `${type}; charset=utf-8` : type });
      return res.end(contents);
    }
    sendJson(res, 404, { error: "找不到页面。" });
  } catch (error) {
    if (error instanceof InputError) return sendJson(res, 400, { error: error.message });
    if (error instanceof VaultError) return sendJson(res, error.status, { error: error.message });
    if (["EACCES", "EPERM", "EROFS", "ENOSPC"].includes(error.code)) {
      return sendJson(res, 400, { error: "无法写入资料文件，请检查目录权限、磁盘空间或文件是否被其他程序占用。" });
    }
    console.error("知匣请求失败", error.code || error.name);
    sendJson(res, 500, { error: "操作失败，请稍后重试。" });
  }
});

server.on("error", error => {
  console.error(error.code === "EADDRINUSE" ? `端口已占用。若知匣已打开，请访问 ${origin}` : error.message);
  process.exitCode = 1;
});
server.listen(port, host, () => {
  console.log(`知匣已启动：${origin}`);
  console.log(`本地资料库：${activePath()}`);
  if (!process.argv.includes("--open")) return;
  const openCommand = process.platform === "win32"
    ? ["rundll32.exe", ["url.dll,FileProtocolHandler", origin]]
    : [process.platform === "darwin" ? "open" : "xdg-open", [origin]];
  launch(...openCommand).catch(() => console.log(`请在浏览器中打开 ${origin}`));
});
