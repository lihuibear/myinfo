# 知匣 · 本地个人档案

在同一页维护个人资料，用荣誉墙整理奖项，用记忆网络浏览关联。每条记录在本机单独存为 JSON 文件。本地 AI 可以帮助录入，外部 MCP 客户端只能读取你授权的条目。

## 启动

需要 Node.js 22.18 或更新版本。已有依赖时，双击 `启动知匣.cmd` 即可。首次安装依赖需要 npm 网络连接。安装完成后可离线运行。

```powershell
npm ci
npm run open
```

[打开知匣](http://127.0.0.1:4317/)。只启动服务可以使用 `npm start`，在终端按 Ctrl+C 退出。`npm test` 使用独立的临时资料库运行回归测试。

## 使用档案

点击顶栏的调色盘切换主题。默认主题是深海青，另有星云紫、冰川蓝、暮光橙、白瓷青和杏仁米。选择浅色主题后，三维画布仍保留暗色背景，便于查看发光节点。主题和资料库视图偏好保存在当前浏览器的本地存储中，不会写入个人资料或备份文件。

- **我的档案**　点姓名、身高等字段可直接编辑。一次保存会写回相关记录，保留未改动的字段、标签和 AI 权限。编辑隐私信息可单独维护证件、联系方式和住址。首页默认遮挡这些值，点眼睛逐项查看。
- **资料详情**　点击眼睛显示或隐藏隐私字段，显示后可复制到系统剪贴板。编辑已有的隐私资料时，点入字段才显示内容。遮挡由分类、标签及字段名决定，仅影响界面显示。查看关联资料后可用左上角箭头返回，点「脑图定位」可以查看该条资料的神经元。
- **添加资料**　选择个人资料、竞赛获奖、荣誉与奖学金、教育、工作或项目经历。表单按类型显示所需字段。也可选「自定义资料」，输入新分类并添加字段。
- **资料库**　右上角可切换列表和卡片视图，保留当前筛选和勾选项。可按分类、关键词或 AI 权限筛选，按名称、添加时间或修改时间排序。勾选多条记录后，可移动到其他分类，或集中授权和撤销。每批最多 500 条。保存时遇到版本冲突，请刷新后核对最新内容。
- **荣誉墙**　汇总「竞赛获奖」与「荣誉与奖学金」两个分类。可以组合筛选年度、级别、类型和关键词。跨学年荣誉归到结束年份，原始日期保留。移出对应分类后，资料仍可在资料库找到。
- **导出简历**　在荣誉墙筛选后点击「导出简历」。勾选需要的部分并核对预览，下载 `resume.json`。可选基本信息、当前筛选出的荣誉及已有的教育、工作、项目经历。基本信息仅选用姓名或昵称、职业和个人网站。请核对自由填写的标题、作品和链接中是否包含隐私。简历文件与整库备份的用途不同。

## 3D 记忆网络

打开[本地三维脑图](http://127.0.0.1:4317/#overview)。每条记录对应一个神经元。点分类会把视角移到对应区域，继续放大时，脑表面逐渐变淡，露出树突、标题和连线。分类位置用于可视化，不代表真实的大脑功能定位。

| 操作 | 效果 |
| --- | --- |
| 左键拖动、单指拖动或方向键 | 旋转三维模型 |
| 滚轮、双指捏合、加减键 | 缩放，范围为 55% 到 1000% |
| 右键拖动、Shift 加拖动或双指平移 | 移动画面 |
| 点记忆神经元 | 聚焦节点，查看关联理由，可继续跳转至相邻记忆 |
| 看全关联 | 将所选记忆及其直接关联一起放到画面内 |
| Ctrl+K 或分类索引 | 搜索定位任意分类或记录 |
| Esc 或返回 | 退回之前的观察位置 |

彩色分支表示所属分类。浅蓝色虚线表示共同标签，金色实线表示备注里的 `[[资料标题]]` 引用。标题变更后需要一并修改引用。总览最多显示六个分类标注，侧栏和索引可进入所有分类。文字拥挤时会隐藏部分标签，选中节点后会显示全部直接关联。右下角可自动旋转、暂停脉冲、重置视角或进入专注模式。

### 本地三维模型

模型取自 [Brain Explorer 的 CC0 脑图谱](https://github.com/StarKnightt/brain-explorer/blob/master/THIRD_PARTY_NOTICES.md)，原始数据为 [OpenNeuro ds006128 1.0.11](https://doi.org/10.18112/openneuro.ds006128.v1.0.11)，许可为 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)。知匣提取大脑皮层、小脑和脑干，转换坐标、计算表面遮光并生成轻量网格。渲染使用 WebGL 2 或本地软件渲染。运行时只读取随应用提供的 `public/brain.bin`。

如需重新生成模型，将[源文件](https://raw.githubusercontent.com/StarKnightt/brain-explorer/master/public/models/brain-atlas.glb)放在本机，在项目根目录执行 `node tools/prepare-atlas.mjs 源文件路径`。脚本会核对源文件版本，全程不读取个人资料库。

## 本地 AI 录入

粘贴自述，或选择「AI 提问」。第一题是预设的，点「问下一题」可让本地模型根据回答追问。点击「生成卡片」，核对并修改整理结果。勾选需要写入档案的字段，再确认保存。未勾选的内容只保存在此次自述卡片里，原文可取消保留。若某个档案字段所在的记录已经授权 AI，更新后仍然可读，确认前界面会提示。

本地推理需要 PATH 中的 Ollama 和已下载的 `gemma3:1b`。知匣按需启动仅监听 `127.0.0.1` 的 Ollama 进程，关闭云端功能，只提交本次输入。首次加载可能需要几十秒。推理失败时仍可使用原文创建卡片，或手动填写。

## 本地 AI 访问权限

1. 在资料库勾选并授权，或在单条资料编辑页开启「允许本地 AI 读取」。授权粒度是整条记录，包含全部字段、标签和备注。新记录默认关闭。
2. 从「AI 访问权限」复制配置，合并到支持 stdio MCP 的本机客户端的 `mcpServers.zhixia` 配置中。
3. 调用 `search_personal_info` 查找已授权资料，用 `get_personal_info` 读取指定条目。关闭权限或删除资料后，后续调用无法再读取。

MCP 以只读方式查询当前资料库。切换目录会影响下一次调用。关闭图形界面后，MCP 仍能从本机读取。已接入旧版时请重启 MCP 客户端以加载当前实现。仅在离线客户端和本地模型中使用此配置。联网客户端可能上传收到的工具结果。

## 文件位置与备份

默认目录为 `%LOCALAPPDATA%\Zhixia\vault-分类记忆`。每个分类一个文件夹，每条资料一个独立的 UTF-8 JSON 文件，可直接用记事本查看。根目录的 `.zhixia.json` 只保存路径、ID 和格式信息，复制时请一起保留。通过界面移动、重命名或删除记录以保持索引同步。

在「文件与备份」填写本地非同步目录的完整路径。「另存并切换」将资料复制到新建或空文件夹。「打开已有资料库」可切换到含索引的根目录。可以导入单条 JSON 文件或整库 JSON 备份，按 ID 去重，导入的新增项默认关闭 AI 权限。导出 Markdown 方便阅读。升级时从旧 JSON 或 SQLite 拆分到分类文件夹，原文件会作为历史备份保留。

**注意**　首页遮挡用于避免旁人直接看到。原始文件与整库备份均为明文，包含完整个人资料。请把资料库、导出文件和旧备份保存在非同步目录，限制其他人访问。

服务只监听 `127.0.0.1`，界面资源随应用提供。通过 `ZHIXIA_PORT` 指定端口，`ZHIXIA_HOME` 指定本地设置目录与默认资料目录，`ZHIXIA_DB` 指定旧 SQLite 迁移来源。MCP 使用官方 SDK 和 Zod。

## 设计参考

| 参考项目 | 在知匣中的应用 |
| --- | --- |
| [TypeMD](https://github.com/typemd/typemd) | 根据资料类型展示字段，筛选并直接编辑 |
| [Basic Memory](https://docs.basicmemory.com/concepts/observations-and-relations) | 用双中括号关联资料，显示反向引用 |
| [MCP Memory](https://github.com/modelcontextprotocol/servers/blob/main/src/memory/README.md) | 用节点和关系浏览记忆，保留知匣自身的授权与只读接口 |
| [JSON Resume](https://jsonresume.org/docs/guides/schema) | 将选中的结构化资料映射为简历字段 |

以上设计和格式在本地实现，使用时无需连接这些服务。

## 首页封面

[本地山景封面](public/mountains.webp) 使用内置 ImageGen 生成，界面加载本地 WebP。生成提示词如下。

> Create an ultra-wide panoramic illustrated scenic background, aspect 3:1. Lush pine-green and jade mountains along a winding silver-green river at sunrise. Poetic modern Chinese landscape art in the style of fine Japanese woodblock prints with delicate hand printed grain, overlapping layered silhouettes, sweeping curved ridgelines, drifting white mist. The far left is a very dark forested emerald mountain, rising to the upper left corner, and the entire lower left remains dark. A glowing round small pale apricot sun at 69% across and 37% from top, in a warm pale peach sky above misty blue-green receding mountain ridges. A couple of small flying cranes in silhouette near the sun. Dramatic tall pine silhouettes framing far right, fine golden reflections of the sun on the winding river in the middle distance. Calm, luxurious, restrained palette, cinematic atmosphere. Compose the important features in the middle horizontal band, safe for further wide cropping. Full bleed artwork only, no words, no seal, no text, no calligraphy, no border, no people, no logo, no UI.
