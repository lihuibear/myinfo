import { createHash, randomUUID } from "node:crypto";
import { lstatSync, readdirSync, rmdirSync, constants, closeSync, copyFileSync, existsSync, fsyncSync, linkSync, mkdirSync, openSync, readFileSync, realpathSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { readLegacyRecords, validateRecord } from "./db.mjs";

const localData = process.env.LOCALAPPDATA || join(homedir(), ".local", "share");
export const storageRoot = resolve(process.env.ZHIXIA_HOME || join(localData, "Zhixia"));
const settingsPath = join(storageRoot, "settings.json");
const defaultPath = join(storageRoot, "vault.json");
const legacyPath = resolve(process.env.ZHIXIA_DB || join(storageRoot, "vault.sqlite"));
const format = "zhixia.personal-vault";
export const fileLimit = 32 * 1024 * 1024;
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;

export class VaultError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

function snapshot(records) {
  return { format, version: 1, records };
}

function readDocument(path) {
  const info = statSync(path);
  if (!info.isFile() || info.size > fileLimit) throw new VaultError("请选择不超过 32 MB 的 JSON 文件。");
  try {
    return JSON.parse(readFileSync(path, "utf8").replace(/^\uFEFF/, ""));
  } catch (error) {
    if (error instanceof SyntaxError) throw new VaultError("文件中的 JSON 格式不正确。");
    throw error;
  }
}

function normalizeDate(value) {
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value))) throw new VaultError("资料文件中的日期格式不正确。");
  return new Date(value).toISOString();
}

function readRecords(document) {
  if (document?.format !== format || document?.version !== 1 || !Array.isArray(document.records)) {
    throw new VaultError("这不是可读取的知匣资料库。请选择由知匣保存或导出的 JSON 文件。");
  }
  const ids = new Set();
  return document.records.map(item => {
    if (!item || typeof item.id !== "string" || !uuid.test(item.id) || item.id !== item.id.toLowerCase() || ids.has(item.id)) {
      throw new VaultError("资料文件包含无效或重复的记忆 ID。");
    }
    ids.add(item.id);
    return {
      id: item.id, ...validateRecord(item),
      createdAt: normalizeDate(item.createdAt), updatedAt: normalizeDate(item.updatedAt)
    };
  });
}

function getExistingAncestor(path) {
  let existing = path;
  while (!existsSync(existing)) {
    const parent = dirname(existing);
    if (parent === existing) throw new VaultError("找不到该路径所在的磁盘。");
    existing = parent;
  }
  return resolve(realpathSync(existing), relative(existing, path));
}

function localPath(input) {
  const path = typeof input === "string" ? input.trim() : "";
  if (!isAbsolute(path) || (process.platform === "win32" && !/^[a-z]:[\\/][^<>:"|?*\u0000-\u001f]*$/i.test(path))) {
    throw new VaultError("请输入本机磁盘上的完整文件夹路径。");
  }
  const candidate = getExistingAncestor(resolve(path));
  if (process.platform === "win32" && !/^[a-z]:\\/i.test(candidate)) throw new VaultError("请选择本机磁盘上的文件。");
  const comparable = value => process.platform === "win32" ? value.toLowerCase() : value;
  const normalized = comparable(candidate);
  if (normalized === comparable(settingsPath)) throw new VaultError("这个文件用于知匣设置，请选择其他文件名。");
  for (const cloudRoot of [process.env.OneDrive, process.env.OneDriveConsumer, process.env.OneDriveCommercial].filter(Boolean)) {
    const root = comparable(resolve(cloudRoot));
    if (normalized === root || normalized.startsWith(root + sep)) throw new VaultError("请选择 OneDrive 同步目录以外的本地文件夹。");
  }
  return candidate;
}

function writeDocument(path, value, createOnly = false) {
  const content = JSON.stringify(value, null, 2) + "\n";
  if (Buffer.byteLength(content) > fileLimit) throw new VaultError("资料库已超过 32 MB，无法保存。");
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const temporary = join(dirname(path), `.zhixia-${randomUUID()}.tmp`);
  const fd = openSync(temporary, "wx", 0o600);
  try {
    try {
      writeFileSync(fd, content, "utf8");
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    if (createOnly) {
      try {
        linkSync(temporary, path);
      } catch (error) {
        if (!["ENOSYS", "ENOTSUP", "EPERM", "EXDEV"].includes(error.code)) throw error;
        copyFileSync(temporary, path, constants.COPYFILE_EXCL);
      }
    } else {
      renameSync(temporary, path);
    }
  } finally {
    if (existsSync(temporary)) unlinkSync(temporary);
  }
}

export function activePath() {
  try {
    const { vaultPath } = readDocument(settingsPath);
    if (typeof vaultPath !== "string" || !isAbsolute(vaultPath)) throw new VaultError("本机的文件位置设置不正确。");
    return vaultPath;
  } catch (error) {
    if (error.code === "ENOENT") return defaultPath;
    throw error;
  }
}

export function describeVault() {
  const vaultPath = activePath();
  const vaultId = createHash("sha256").update(vaultPath).digest("hex");
  return { vaultPath, vaultId };
}

const indexName = ".zhixia.json";

function filePart(value) {
  const safe = value.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").replace(/[ .]+$/, "");
  if (!safe || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(safe)) return "_" + safe;
  return safe;
}

function folderName(category) {
  const name = filePart(category);
  if (name === category && !/[A-Z]/.test(name) && !name.startsWith(".")) return name;
  return name + "-" + createHash("sha256").update(category).digest("hex").slice(0,8);
}

function checkedPath(root, entry) {
  const { folder, file } = entry;
  if (typeof folder !== "string" || typeof file !== "string" ||
      filePart(folder) !== folder || filePart(file) !== file || !file.endsWith(".json")) {
    throw new VaultError("资料库索引中的文件名无效。");
  }
  const directory = join(root, folder);
  const path = join(directory, file);
  if (lstatSync(directory, {throwIfNoEntry:false})?.isSymbolicLink() ||
      lstatSync(path, {throwIfNoEntry:false})?.isSymbolicLink()) {
    throw new VaultError("资料目录中存在符号链接，请使用本机普通文件夹。");
  }
  return path;
}

function readIndex(root) {
  const path = join(root, indexName);
  if (lstatSync(path).isSymbolicLink()) throw new VaultError("资料库索引不能使用符号链接。");
  const index = readDocument(path);
  if (index?.format !== format || index.version !== 2 || !Array.isArray(index.entries)) {
    throw new VaultError("请选择知匣创建的分类资料库文件夹。");
  }
  return index.entries;
}

// Publish only after all new files are complete. The index holds paths, never memory contents.
function commit(root, entries, additions, removed = [], creating = false) {
  const replaced = new Set(removed.map(entry => entry.id));
  const next = entries.filter(entry => !replaced.has(entry.id));
  const written = [];
  try {
    for (const record of additions) {
      const entry = {
        id: record.id,
        folder: folderName(record.category),
        file: `${filePart(record.title).slice(0,48)} - ${record.id} - ${randomUUID().slice(0,8)}.json`
      };
      const path = checkedPath(root, entry);
      writeDocument(path, record, true);
      written.push(path);
      next.push(entry);
    }
    writeDocument(join(root,indexName), {format, version:2, entries:next}, creating);
  } catch (error) {
    for (const path of written) {
      try { unlinkSync(path); } catch { /* Only unpublished files may remain. */ }
    }
    throw error;
  }
  const leftovers = [];
  for (const entry of removed) {
    const path = checkedPath(root,entry);
    try {
      unlinkSync(path);
    } catch {
      leftovers.push(path);
    }
    try { rmdirSync(dirname(path)); } catch { /* Keep nonempty folders. */ }
  }
  if (leftovers.length) throw new VaultError("索引已更新，但部分旧文件仍在磁盘上，请检查权限并刷新。");
}

function createLibrary(root, records) {
  if (existsSync(root) && (!statSync(root).isDirectory() || readdirSync(root).length)) {
    throw new VaultError("请选择新的或空的文件夹。现有资料库可用「打开已有资料库」切换。",409);
  }
  mkdirSync(root,{recursive:true,mode:0o700});
  commit(root,[],records,[],true);
}

export function initializeVault() {
  const previous = activePath();
  if (existsSync(previous) && statSync(previous).isDirectory()) return;
  if (!existsSync(previous) && existsSync(settingsPath)) return;
  const records = existsSync(previous) ? readRecords(readDocument(previous))
    : existsSync(legacyPath) ? readLegacyRecords(legacyPath) : [];
  const root = join(dirname(previous),basename(previous,extname(previous)) + "-分类记忆");
  let target = root;
  if (existsSync(root)) target += "-" + randomUUID().slice(0,8);
  createLibrary(target,records);
  writeDocument(settingsPath,{vaultPath:target});
}

function readVault(root) {
  try {
    const entries = readIndex(root);
    const raw = entries.map(entry => {
      const record = readDocument(checkedPath(root, entry));
      if (record?.id !== entry.id) throw new VaultError("记忆文件与索引不一致。");
      return record;
    });
    return readRecords(snapshot(raw)).sort((a,b) => b.updatedAt.localeCompare(a.updatedAt));
  } catch (error) {
    if (["ENOENT","ENOTDIR"].includes(error.code)) throw new VaultError("找不到资料库或其中的记忆文件。请检查文件位置。",404);
    if (["EACCES","EPERM"].includes(error.code)) throw new VaultError("无法读取资料库，请检查文件权限。",403);
    throw error;
  }
}

export function readVaultRecords() {
  return readVault(activePath());
}

export function selectVault(input, mode) {
  let path = localPath(input);
  if (mode === "open") {
    if (existsSync(path) && statSync(path).isFile()) {
      const records = readRecords(readDocument(path));
      path = join(dirname(path),basename(path,extname(path))+"-分类记忆");
      createLibrary(path, records);
    } else {
      readVault(path);
    }
  } else if (mode === "copy") {
    createLibrary(path,readVaultRecords());
  } else {
    throw new VaultError("请选择保存方式。");
  }
  writeDocument(settingsPath,{vaultPath:path});
  return path;
}


export function saveBatch(inputs) {
  if (!Array.isArray(inputs) || !inputs.length || inputs.length > 500) {
    throw new VaultError("一次可修改 1 至 500 条资料。");
  }
  const path = activePath();
  const current = new Map(readVault(path).map(record => [record.id, record]));
  const changed = new Set();
  const saved = inputs.map(input => {
    const data = validateRecord(input);
    const id = input.id || randomUUID();
    const prior = current.get(id);
    if (changed.has(id)) throw new VaultError("提交了重复的资料。");
    if (input.id && !prior) throw new VaultError("资料已删除，请刷新后重试。", 404);
    if (prior && input.expectedUpdatedAt !== prior.updatedAt) {
      throw new VaultError("资料已在其他窗口更新，请刷新后再保存。", 409);
    }
    changed.add(id);
    const now = new Date(Math.max(Date.now(), prior ? Date.parse(prior.updatedAt) + 1 : 0)).toISOString();
    return { id, ...data, createdAt: prior?.createdAt || now, updatedAt: now };
  });
  const entries = readIndex(path);
  commit(path, entries, saved, entries.filter(entry => changed.has(entry.id)));
  return saved;
}

export function saveMemory(input, id) {
  return saveBatch([{ ...input, id }])[0];
}

export function deleteMemory(id, expectedUpdatedAt) {
  const path = activePath();
  const records = readVault(path);
  const current = records.find(record => record.id === id);
  if (!current) return false;
  if (expectedUpdatedAt && expectedUpdatedAt !== current.updatedAt) throw new VaultError("这条记忆在别处更新过。请刷新后再删除。", 409);
  const entries = readIndex(path);
  commit(path, entries, [], entries.filter(entry => entry.id === id));
  return true;
}

export function importVault(document) {
  const incoming = readRecords(document?.id ? snapshot([document]) : document);
  const path = activePath();
  const existing = readVault(path);
  const ids = new Set(existing.map(record => record.id));
  const additions = incoming.filter(record => !ids.has(record.id)).map(record => ({ ...record, aiRead: false }));
  if (additions.length) commit(path, readIndex(path), additions);
  return { added: additions.length, skipped: incoming.length - additions.length };
}

function textInline(text) {
  return text.replace(/\s+/g, " ").replace(/[\\`*_{}\[\]()#+\-.!|<>]/g, "\\$&");
}

function plainBlock(text) {
  return text.split(/\r?\n/).map(line => "    " + line).join("\n");
}

export function exportVault(type) {
  const records = readVaultRecords();
  if (type === "json") return JSON.stringify(snapshot(records), null, 2) + "\n";
  const sections = records.map(record => [
    `## ${textInline(record.title)}`,
    `分类 · ${textInline(record.category)}  \n更新于 · ${record.updatedAt}  \nAI 读取 · ${record.aiRead ? "已授权" : "仅自己"}`,
    record.tags.length ? `标签 · ${record.tags.map(textInline).join("、")}` : "",
    record.summary ? plainBlock(record.summary) : "",
    record.fields.length ? `### 字段\n\n${plainBlock(record.fields.map(({ label, value }) => `${label}：${value}`).join("\n"))}` : "",
    record.notes ? `### 备注\n\n${plainBlock(record.notes)}` : ""
  ].filter(Boolean).join("\n\n"));
  return ["# 知匣 · 个人记忆", ...sections].join("\n\n") + "\n";
}

export function searchSharedRecords(query, limit) {
  const needle = query.toLocaleLowerCase();
  return readVaultRecords().filter(record => {
    if (!record.aiRead) return false;
    return [record.title, record.category, record.summary, record.notes, ...record.tags,
      ...record.fields.flatMap(({ label, value }) => [label, value])]
      .some(value => value.toLocaleLowerCase().includes(needle));
  }).slice(0, limit).map(({ id, title, category, summary, tags, updatedAt }) => ({ id, title, category, summary, tags, updatedAt }));
}

export function getSharedRecord(id) {
  return readVaultRecords().find(record => record.id === id && record.aiRead);
}
