# space 面板的页面共用一套框架

跨页操作和共用导航列宽度已由 [0015](0015-panel-pages-stay-independent.md) 取代；共用框架和视觉实现保留。

面板的页面用同一套框架，以 T3 Code `09a54f01` 右侧面板（`RightPanelTabs` 里的 Files surface）为唯一基准。T3 的 surface 之间不一致的地方（树默认开关、默认宽度、树头高度），取 Files surface 的做法。

- **框架**：面板头和 `panel-body` 同为一整面 `chrome`，靠分隔线和工作区分开；内容区（Files 的文件）在 `background` 上，导航列和工具栏留在 `chrome`，照 T3 右侧面板。面板头之下每页一条常驻全宽工具栏，左边是“在看什么”，右边是页面工具，最右是导航开关；其下内容在左、导航列在右。
- **导航列**：每页只有一列，一样的边框和列头。
- **树**：页面用 `shared/` 里同一个文件树行，规格照 T3 的 Pierre compact 树。选中只表示一个当前文件。
- **菜单**：文件行同一份右键菜单，菜单项由 `shared/` 里同一个函数算出，尺寸照 `astra-menu`；面板自己画，不开 `astra-menu` 的 overlay。
- **状态**：加载、空、错误用一套组件。
- **字体**：面板里的界面文字跟随布局字体，等宽字体只给代码，取自设置，不写死字体名。

现行规格见 [space-panel](../internals/specs/space-panel.md) 和 [files](../internals/specs/files.md)。

## Considered Options

- **只统一 token（色、圆角、字号），保留各自的结构**：最省，但头部高度、横线、导航列仍然在跳，不一致的根在结构。
- **两列导航**：两列在默认宽度 681 下放不下内容；T3 没有两列导航。

## Consequences

- 设置里的 Files: Tree / List（`fileList`）删除。
- 默认宽度下导航列占 256，内容区比整宽时窄（约 425）；可以关掉导航列或放大面板。
