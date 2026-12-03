# 详情是主工作区按钮下的原生 popup

和 [0017](0017-space-panel-surfaces.md) 的面板标签是两件事。

详情是主工作区按钮下的原生 popup，不是标签。Workspace 放 locked 机器／目录、Open in、全局 Actions；不含分支切换、PR信息或Git写操作。打开时捕获来源，space／终端标签改变即失效。面板入口在窗口右上，打开面板收起详情；放大时进入详情先恢复工作列。

宿主验证已确认本机 `open -Ra`／`open -a`：Open in 列 Finder 和已装编辑器，全局记上次目标，缺失回退 Finder，远程置灰。

详情按 T3 `threadDetailsPanelStyles.ts` 的整行／locked／split 结构实现，尺寸颜色取本仓 token。机器行无 hover／chevron，folder 仅 tooltip，整行右键复制；Open in 菜单只选偏好、主按钮执行。Actions 保持全局数据，有动作 split、空时 Add action，编辑保留父详情。split 菜单同整行宽、开启时保留中线／on底。卡片右键可切三个实际实现的项的显隐并Reset，全隐藏保留恢复入口。

菜单打开时不预先高亮任何行；动作名被截断时才给提示；文案用 GLOSSARY 的词，不照抄 T3。每层菜单都是独立的原生 popup，挂在它的行下或旁边，和 astra-menu、Files 的级联同一套做法。只有详情本身盯来源，下级菜单随它关闭。

详情可用键盘操作：键盘打开时第一个控件带焦点环，↑／↓ 换行、←／→ 换 split 的两半；键盘打开的行菜单首行点亮，关闭后键盘回到它的箭头；电脑名行不进方向键。

当前行为见 [Details 规格](../internals/specs/details.md)。
