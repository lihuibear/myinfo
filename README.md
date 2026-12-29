<p align="center">
  <img src="public/icon.svg" width="64" height="64" alt="">
</p>

<h1 align="center">知匣 · 本地个人档案</h1>

<p align="center">
  把项目、经历和荣誉按分类保存在本机，在 3D 记忆网络里看见它们的联系。
</p>

<p align="center">
  <a href="#快速开始">快速开始</a> ·
  <a href="#记忆网络">记忆网络</a> ·
  <a href="#我的档案">我的档案</a> ·
  <a href="#资料库">资料库</a> ·
  <a href="#本地-ai">本地 AI</a> ·
  <a href="#文件与备份">文件与备份</a>
</p>

![深海青主题的 3D 记忆网络，46 条模拟资料按 7 个分类分布在脑图上，金色连线跨越项目和竞赛等分类](docs/screenshots/network.png)

<p align="center"><em>三张截图均来自独立的模拟环境。林禾、个人资料、项目和奖项均为虚构。</em></p>

知匣把每条资料保存为一个独立的 JSON 文件。关掉应用，依然可以用文本编辑器打开。你可以手动整理资料，也可以让本地模型把自述整理成卡片，再决定哪些记录允许 AI 读取。

## 快速开始

准备 **Node.js 22.18 或更高版本**。克隆仓库或下载 ZIP 解压后，在项目根目录运行以下命令。

```sh
npm ci
npm run open
```

浏览器会打开 [本地工作区](http://127.0.0.1:4317/)。首次安装依赖需要联网，安装完成后即可离线使用。Windows 用户以后可以直接双击 `启动知匣.cmd`。

**先体验，再录入。** 空资料库中打开「记忆网络」，点击「查看示例」即可探索内置样例。退出预览后，点击「添加资料」创建自己的第一条记录。内置样例与本文截图使用不同的模拟数据。

## 记忆网络

每条资料对应一个神经元。拖动脑图旋转，滚轮放大，脑表面会逐渐淡出，露出记忆标题和连接。点击神经元可以查看关联理由。

以图中的「城市声景地图」为例，给项目和「河岸声音采集」加上同一个 `声音` 标签，再在比赛记录的备注里写下 `参赛作品：[[城市声景地图]]`。回到脑图，选中项目并点「看全关联」，就能从一件作品找到它的原始素材和获奖记录。

- **金色实线**表示备注中的 `[[资料标题]]` 引用。重命名资料后，请同步修改引用。
- **浅蓝虚线**表示共同标签，**彩色分支**表示所属分类。总览最多标注六个分类，其余分类可从侧栏或分类索引进入。

<details>
<summary>查看鼠标、触控和键盘操作</summary>

| 操作 | 效果 |
| --- | --- |
| 左键拖动、单指拖动或方向键 | 旋转三维模型 |
| 滚轮、双指捏合、加减键 | 缩放，范围为 55% 到 1000% |
| 右键拖动、Shift 加拖动或双指平移 | 移动画面 |
| 点记忆神经元 | 聚焦节点，查看关联理由，可继续跳转至相邻记忆 |
| 看全关联 | 将所选记忆及其直接关联一起放到画面内 |
| Ctrl+K 或分类索引 | 搜索定位任意分类或记录 |
| Esc 或返回 | 退回之前的观察位置 |

右下角可开启自动旋转、暂停脉冲、重置视角或进入专注模式。脑区位置仅用于可视化，不代表真实的大脑功能定位。

</details>

## 我的档案

基本信息、经历和荣誉集中在一页。点击字段可直接编辑，保存时会写回各自的资料文件。右侧的荣誉概览可以按级别查看获奖记录。

![我的档案页面，虚构角色林禾的基本信息、默认遮挡的隐私字段、九项荣誉的级别分布和近期奖项](docs/screenshots/profile.png)

- **隐私信息**默认遮挡，点击眼睛可逐项查看。资料详情中，显示后才能复制该字段。遮挡仅影响界面，原始文件仍是明文。
- **荣誉墙**汇总「竞赛获奖」和「荣誉与奖学金」，可按年度、级别、类型和关键词筛选。跨学年荣誉归到结束年份，原始日期保留。
- **导出简历**时可选基本信息、筛选后的荣誉，以及教育、工作和项目经历。基本信息只选用姓名或昵称、职业和个人网站。下载 `resume.json` 前请在预览中检查自由填写的文字和链接。

## 资料库

在「仅自己」和「AI 可读」之间切换，检查哪些资料已授权。图中「城市声景地图」允许 AI 读取，关联的获奖记录仍然仅自己可见。**关联不会传递权限。**

![冰川蓝主题的资料库卡片视图，展示模拟项目、比赛和生活记录，以及分类、搜索和每张卡片的 AI 权限](docs/screenshots/library.png)

- **添加**时可选个人资料、竞赛、荣誉、教育、工作或项目模板，也可自定义分类和字段。
- **查找**时可切换列表和卡片视图，按分类、关键词或 AI 权限筛选，按名称、添加时间或修改时间排序。切换视图会保留筛选和勾选项。
- **批量管理**支持移动分类、授权和撤销，每批最多 500 条。遇到版本冲突时请刷新并核对最新记录。

顶栏调色盘提供深海青、星云紫、冰川蓝、暮光橙、白瓷青和杏仁米六种主题。偏好保存在当前浏览器中。浅色主题下三维画布仍保留暗色背景。

## 本地 AI

### 从自述生成卡片

手动录入无需模型。使用 AI 录入时，请先安装 Ollama，确保终端能执行 `ollama`，并提前下载模型。

```sh
ollama pull gemma3:1b
```

粘贴自述，或选择「AI 提问」。第一题是预设的，点「问下一题」可让本地模型根据回答追问。点击「生成卡片」，核对并修改整理结果。勾选需要写入档案的字段，再确认保存。未勾选的内容只保存在此次自述卡片里，原文可取消保留。若某个档案字段所在的记录已经授权 AI，更新后仍然可读，确认前界面会提示。

知匣按需启动仅监听 `127.0.0.1` 的 Ollama 进程，关闭云端功能，只提交本次输入。首次加载可能需要几十秒。推理失败时仍可使用原文创建卡片，或手动填写。

### 通过 MCP 只读查询

1. 在资料库勾选并授权，或在单条资料编辑页开启「允许本地 AI 读取」。授权粒度是整条记录，包含全部字段、标签和备注。新记录默认关闭。
2. 从「AI 访问权限」复制配置，合并到支持 stdio MCP 的本机客户端的 `mcpServers.zhixia` 配置中。
3. 调用 `search_personal_info` 查找已授权资料，用 `get_personal_info` 读取指定条目。关闭权限或删除资料后，后续调用无法再读取。

MCP 以只读方式查询当前资料库。切换目录会影响下一次调用。关闭图形界面后，MCP 仍能从本机读取。已接入旧版时请重启 MCP 客户端以加载当前实现。

> [!IMPORTANT]
> 如果资料必须留在本机，请仅连接离线客户端和本地模型。联网客户端可能上传收到的工具结果。撤销授权会阻止后续查询，无法收回客户端已经读取的内容。

## 文件与备份

Windows 默认目录为 `%LOCALAPPDATA%\Zhixia\vault-分类记忆`。每个分类一个文件夹，每条资料一个独立的 UTF-8 JSON 文件。根目录的 `.zhixia.json` 保存索引，复制时请一起保留。请在界面中移动、重命名或删除记录，让索引与文件保持一致。

| 目的 | 在「文件与备份」中操作 |
| --- | --- |
| 迁移到新目录 | 填写本地完整路径，选择「另存并切换」，目标应为新建或空文件夹 |
| 切换已有资料库 | 选择「打开已有资料库」，指向含索引的根目录 |
| 备份和恢复 | 导出整库 JSON，或导入单条记录和整库 JSON。导入按 ID 去重，新增项默认关闭 AI 权限 |
| 在其他应用中阅读 | 导出 Markdown，或直接用文本编辑器打开单条 JSON |

> [!WARNING]
> 资料文件和备份均为明文。请使用非同步目录，限制访问权限，并将资料、简历和备份保存在代码仓库之外。升级旧版 JSON 或 SQLite 资料库时，原文件会作为历史备份保留。

## 运行与开发

服务只监听 `127.0.0.1`。使用 `npm start` 仅启动服务，按 Ctrl+C 停止。`npm test` 使用独立的临时资料库运行回归测试。

| 环境变量 | 作用 |
| --- | --- |
| `ZHIXIA_PORT` | 本地服务端口，默认 `4317` |
| `ZHIXIA_HOME` | 本地设置目录与默认资料目录 |
| `ZHIXIA_DB` | 旧版 SQLite 迁移来源 |

### 本地三维模型

模型取自 [Brain Explorer 的 CC0 脑图谱](https://github.com/StarKnightt/brain-explorer/blob/master/THIRD_PARTY_NOTICES.md)，原始数据为 [OpenNeuro ds006128 1.0.11](https://doi.org/10.18112/openneuro.ds006128.v1.0.11)，许可为 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)。知匣提取大脑皮层、小脑和脑干，转换坐标、计算表面遮光并生成轻量网格。渲染使用 WebGL 2 或本地软件渲染。运行时只读取随应用提供的 `public/brain.bin`。

如需重新生成模型，将[源文件](https://raw.githubusercontent.com/StarKnightt/brain-explorer/master/public/models/brain-atlas.glb)放在本机，在项目根目录执行 `node tools/prepare-atlas.mjs 源文件路径`。脚本会核对源文件版本，全程不读取个人资料库。

## 设计参考

| 参考项目 | 在知匣中的应用 |
| --- | --- |
| [TypeMD](https://github.com/typemd/typemd) | 根据资料类型展示字段，筛选并直接编辑 |
| [Basic Memory](https://docs.basicmemory.com/concepts/observations-and-relations) | 用双中括号关联资料，显示反向引用 |
| [MCP Memory](https://github.com/modelcontextprotocol/servers/blob/main/src/memory/README.md) | 用节点和关系浏览记忆，保留知匣自身的授权与只读接口 |
| [JSON Resume](https://jsonresume.org/docs/guides/schema) | 将选中的结构化资料映射为简历字段 |

以上设计和格式在本地实现，使用时无需连接这些服务。

<details>
<summary>附带插图与生成说明</summary>

[山景插图](public/mountains.webp) 使用内置 ImageGen 生成，界面加载本地 WebP。生成提示词如下。

> Create an ultra-wide panoramic illustrated scenic background, aspect 3:1. Lush pine-green and jade mountains along a winding silver-green river at sunrise. Poetic modern Chinese landscape art in the style of fine Japanese woodblock prints with delicate hand printed grain, overlapping layered silhouettes, sweeping curved ridgelines, drifting white mist. The far left is a very dark forested emerald mountain, rising to the upper left corner, and the entire lower left remains dark. A glowing round small pale apricot sun at 69% across and 37% from top, in a warm pale peach sky above misty blue-green receding mountain ridges. A couple of small flying cranes in silhouette near the sun. Dramatic tall pine silhouettes framing far right, fine golden reflections of the sun on the winding river in the middle distance. Calm, luxurious, restrained palette, cinematic atmosphere. Compose the important features in the middle horizontal band, safe for further wide cropping. Full bleed artwork only, no words, no seal, no text, no calligraphy, no border, no people, no logo, no UI.

</details>
