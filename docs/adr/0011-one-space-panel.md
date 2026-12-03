# Files 在唯一的 space 面板里

开关只有一份、不按 space 记这一条，已由 [0012](0012-each-space-keeps-its-panel.md) 取代。

Files 放进窗口右侧唯一的 space 面板：全高、和侧栏对称，跨标签固定，内容跟随当前 space。面板只有一个，开关和宽度也只有一份，不按 space 记。

面板沿用 Herdr 自带布局的结构和 id：`panel` 列里一个 `panel-body` stack，用 `layout.select`、`layout.show`、`layout.hide` 切换。顶上 40px 的面板头由 `astra-chrome` 画，列出 stack 里实际有的页。

面板里内容在左、导航在右：导航贴窗口外沿、内容贴标签区，和左侧栏对称。Files 是右边文件树、左边文件内容。

## Considered Options

- **面板放在标签栏下面（Herdr 自带布局的位置）**：看起来属于当前标签，和“跨标签固定”相反。
- **每个 space 记自己的面板开关**（Herdr 自带布局的做法）：面板只有一个位置，切 space 时忽开忽关，人得猜它会不会在。

## Consequences

- 一个 mod 副本服务所有 space：Files 按 space id 记自己的状态（展开和选中文件）。
- 面板默认和标签区一样宽，可以拖。
