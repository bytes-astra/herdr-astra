# Files 的结构与交互跟随 T3 Code

Files 的结构和交互照 T3 Code 的 Files 面板，尺寸、边距、颜色和圆角取本布局 token，Files 的规格见 [specs/files](../internals/specs/files.md)。修订 [0013](0013-space-panel-pages-share-one-frame.md) 的 Files 常驻工具栏、强制同头/同状态，以及 [0017](0017-space-panel-surfaces.md) 的“目录面包屑仅定位树”。

- 通用 Files 直接显示整宽树；打开文件后左边是内容，右边是导航列里的树。文件头是 inline：面包屑、Open in、Preview/Code、Wrap、Tree，后三个固定槽，不适用时禁用（T3 条件隐藏 Preview/Code 和 Wrap，这里有意不同，Tree 位置不动）。
- **一棵树**：Files 用 `shared/file-tree.js` 的 `treeRow`，几何不随插槽变化；没有折叠箭头，目录图标开合两态表示展开，图标都用 T3/Pierre 图形。Catppuccin 图标包删除。
- 搜索过滤同一棵树，子串匹配，结果超过200时文件名命中、路径短的优先留下。搜索词和它的结果一起提交，界面不会把一次搜索的结果显示在另一个搜索词下；还没搜的词显示加载。
- 单选。焦点只在用户从树或面包屑发起时进入树；标签切换、命令等外部定位只滚动和选中，不夺走终端的键盘。
- 菜单（行菜单、面包屑目录菜单、Open in）是 Files 自己的原生 popup，和布局其余菜单一致；目录菜单照 T3 只开一个，原地换目录，顶上一行 Back 回上一级，最高到打开它的那级面包屑。Open in 菜单与详情共用一份（`shared/open-in.js`）。cmd-w 先关菜单，再关标签。
- 目录面包屑从文件旁边打开目录 surface，保留原文件和 trail；目录之间继续导航原位替换。目录不当文本读取。
- 只在面板显示 Files 时读取，刷新还要窗口在前（还没读到的树和文件不等窗口）；全部展开最多200目录、4路读取，折叠、单目录操作和搜索使旧展开失效。

保留只读、每 space 共用树和有界预览缓存，不加入编辑/保存。T3 的 Web 文档/媒体预览没有对应 GPUI 接口。Herdr 有原生 drag_paths，Files 树可拖进终端，由宿主处理路径与跨机器规则；Insert 作为独立的剪贴板入口保留。源码和 Markdown 内容区阻断冒泡的左键按下，避免根元素夺走原生选择焦点；`EditorState` 只暴露语言、文本、字体、字号、行号／折叠开关、readonly、soft_wrap 和语法色，没有 gutter 底色或高度，整窗 `set_theme` 会波及其他控件，所以 gutter 无法完全照 T3；自绘 HTML 原型在 4 万行文件上卡在绘制，不进产品。保留原生 readonly Editor，gutter 是已知缺口。搜索用子串过滤加排序（文件名命中、路径短的优先），没有多选，只在人从树或面包屑发起时聚焦树。逐项规格见 [specs/files](../internals/specs/files.md)。
