export const categoryCatalog = [
  { name: "个人档案", icon: "person", color: "#387960", tint: "#e8f3eb" },
  { name: "工作学习", icon: "work", color: "#6c80a5", tint: "#eaf0f8" },
  { name: "生活偏好", icon: "heart", color: "#b67b3c", tint: "#fbf0e1" },
  { name: "健康管理", icon: "health", color: "#a96a85", tint: "#f8edf3" },
  { name: "财务记录", icon: "wallet", color: "#4f8e94", tint: "#e9f3f4" },
  { name: "其他", icon: "file", color: "#777e87", tint: "#eef0f2" }
];

const examples = [
  ["个人简介", 0, "称呼、所在地和日常自我介绍", ["基本资料"], true, [["称呼", "林禾"], ["所在城市", "杭州"], ["常用语言", "简体中文"]]],
  ["常用联系方式", 0, "电子邮箱与联系时间偏好", ["联系方式"], false, [["电子邮箱", "linhe@example.invalid"], ["联系时间", "工作日 10:00 至 18:00"]], "所有联系方式均为演示数据。", "contact"],
  ["当前工作项目", 1, "近期工作重点与协作事项", ["工作", "项目"], true, [["项目", "整理团队知识库"], ["本周目标", "完成目录与术语表"]]],
  ["饮食与出行偏好", 2, "常用餐饮、交通与旅行偏好", ["偏好"], true, [["餐饮", "偏好清淡"], ["市内交通", "优先地铁"]]],
  ["运动计划", 3, "每周活动目标与记录方式", ["运动"], false, [["活动目标", "每周散步三次"]]],
  ["月度预算分类", 4, "个人支出记录的分类规则", ["预算"], false, [["分类", "交通、餐饮、阅读、日常"]]],
  ["学习路线", 1, "当前学习目标与进度", ["学习"], false, [["方向", "摄影基础"], ["下一步", "练习曝光补偿"]]],
  ["个人纪念日", 0, "想记住的日期与事项", ["日期"], false, [["事项", "第一次长途旅行"], ["日期", "10 月 5 日"]]]
];

export const demoRecords = examples.map(([title, category, summary, tags, aiRead, fields, notes = "", glyph], index) => {
  const date = new Date();
  date.setDate(date.getDate() - [0, 1, 2, 4, 5, 9, 12, 16][index]);
  return {
    id: `sample-${index}`, title, category: categoryCatalog[category].name, summary, tags, aiRead,
    fields: fields.map(([label, value]) => ({ label, value })), notes,
    glyph, createdAt: date.toISOString(), updatedAt: date.toISOString()
  };
});
