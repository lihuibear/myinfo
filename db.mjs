import { DatabaseSync } from "node:sqlite";

export function readLegacyRecords(path) {
  const db = new DatabaseSync(path, { readOnly: true, timeout: 3000 });
  try {
    return db.prepare("SELECT * FROM records ORDER BY updated_at DESC, id").all().map(row => ({
      id: row.id, title: row.title, category: row.category, summary: row.summary, notes: row.notes,
      fields: JSON.parse(row.fields), tags: JSON.parse(row.tags), aiRead: Boolean(row.ai_read),
      createdAt: row.created_at, updatedAt: row.updated_at
    }));
  } finally {
    db.close();
  }
}

export class InputError extends Error {}

function readText(value, label, max, required = false) {
  if (typeof value !== "string") throw new InputError(`${label}格式不正确。`);
  const text = value.trim();
  if (required && !text) throw new InputError(`请填写${label}。`);
  if (text.length > max) throw new InputError(`${label}最多 ${max} 个字符。`);
  return text;
}

export function validateRecord(data) {
  if (!data || typeof data !== "object") throw new InputError("资料格式不正确。");
  if (!Array.isArray(data.fields) || data.fields.length > 20) throw new InputError("最多添加 20 个字段。");
  if (!Array.isArray(data.tags) || data.tags.length > 12) throw new InputError("最多添加 12 个标签。");
  return {
    title: readText(data.title, "标题", 80, true),
    category: readText(data.category, "分类", 24, true),
    summary: readText(data.summary, "摘要", 200),
    notes: readText(data.notes, "备注", 8000),
    fields: data.fields.map(field => ({
      label: readText(field?.label, "字段名称", 40, true),
      value: readText(field?.value, "字段内容", 400, true)
    })),
    tags: [...new Set(data.tags.map(tag => readText(tag, "标签", 24, true)))],
    aiRead: data.aiRead === true
  };
}
