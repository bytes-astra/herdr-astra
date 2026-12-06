# Files 页按方法簇拆成模块，模块之间不互相 import

`mods/astra-files/main.js` 是一个 928 行的 `Files extends View`，55 个方法里混着五种互不相干的事：每个 space 的生死（`stateFor`/`drop`/`slim`/`sync`）、目录读数（`list`/`recheck`）、一个文件的内容与它的编辑器（`read`/`loadPreview`/`colorLater`）、搜索（`find`/`setQuery`）、树的形状（`toggle`/`rows`/`foldAll`）。改其中任何一种，都要读完整个文件。

所以把它拆成几个 mod-local 模块，一个文件一种事。

**切分按方法簇，不按状态归属。** `st` 是**一条共享的可变记录**，不是可以切开的字段集合：实测 `drop`（main.js:185-191）一次写 `previews`/`view`/`entries`/`ignored`/`rows`/`index`/`paths`/`lower`/`last`/`found` 十个字段，横跨五个模块；`slim`（:192-198）写 `expanded`/`file`/`fileBorn`/`focus`/`folder`/`seen`/`selected`/`trail`/`query`；`recheck`（:320-350）写 `paths`/`query`/`pick`/`refresh`/`git`；`sync`（:199-252）写 `previews`/`view`/`file`/`seen`/`trail`/`focus`/`pick`。所以模块**拥有方法，不拥有字段**；字段仍只有 `st` 一处。

**模块之间零 import，全部经 view 到达彼此**，环在结构上不可能出现：一个模块要调兄弟模块的方法，走 `view.<那个模块>`，而不是 import 它。

**每个模块导出一个工厂，返回一组方法，把它自己的可变状态关进闭包。** `lastImage`、图片缓存的 set、读并发的闸门（`reading`/`waiting`/`limited`）从此不再是 `main.js` 的模块级变量，而是各自模块的私有状态。这跟 `astra-tabs` 的做法一致：`navigation.js` 745 行，只导出一个 `navigation()`，`main.js` 拿 `this.navigation.handle(...)`。

**留在 `main.js` 的是 View 本体**：自己的方法（`init`/`close`/`current`/`sync`/`sleep`/`pick`/`chooseRow`/`navigate`/`source`/`rowMenu`）、共享词汇（`inPanel`/`shown`/`unread`/`works`/`going`/`fresh`/`live`/`changed`/`found`/`supersedeReveal`/`activeTab`/`tabKey`/`fits`/`small`/`wantsColor`/`editorStyle`）、全部绘制，以及各模块方法的一行委托。

拆分后 `main.js` 约 500 行，和 `astra-tabs/main.js`（651 行）同量级。

## 为什么不是按状态切

试过，切不通：`st` 的每个字段几乎都被两个以上的方法写。`drop`/`slim`/`sync` 这几个方法天生横跨模块，硬切的结果是每个模块都要操作别人的字段，模块边界变成一层假象。

## 为什么不是按行数切

历史改动并不集中在某几簇：把 `git log -p --follow` 的每次改动行归属到所在方法，改动最多的是 `init`(56 行次)、`sync`(54)、`tree`(51)、`find`(44)、`loadPreview`(39)、`toolbar`(39)、`read`(38)、`toggle`(33)、`foldAll`(32)、`recheck`(31)、`list`(30)——均匀铺开，没有哪个簇是热点。所以拆分的理由不是"把热代码挪到一处"，而是文件确实太大，且仓库自己的 `astra-tabs` 就是这么分的。拆完 `main.js` 仍是全文件最复杂的方法（54 行、15 个 `this.` 目标、同时触五个模块），它必须留在 `main.js` 当协调者。

## 代价

- `st` 仍是共享可变记录，两个模块改同一个字段的可能性照旧。真正的解法是把它拆成几个独立对象，那是重写而不是拆分。
- 模块之间零 import 是**约定**，代码本身不强制。将来有人直接 import，环会回来。
- **经 view 到达的调用，静态分析看不见。** 一个模块调兄弟模块（`view.listing.list(st, p)`）时，import 图里没有这条边，所以 codegraph 这类工具报的 blast radius 和调用者列表是**不完整的**：它只算 import 到的和本文件内的。`grep 'view\.listing'` 找得到，调用图找不到。改动一个模块的方法时，别只信工具报的影响面。
- 五个新文件各有一个工厂，每个工厂是一层间接。`view.preview.load(st, rel, cx)` 比 `this.loadPreview(st, rel, cx)` 长。
- `check-files.cjs` 把所有文件拼进同一个 vm 作用域，顶层名必须全局唯一；每多一个文件，这个约束就多一分要小心的余地。

## Considered Options

- **按状态归属切模块**：否决。`st` 是共享记录，字段切不开；`drop`/`slim`/`sync` 天生横跨，硬切出来的边界是假的。
- **先抽一个 `constants.js` 收走所有顶层常量**：否决。原本是为消除循环 import，但模块零 import 一条规则已经让环无从产生；而 `CACHE` 归 `init` 用、`SYNC_MAX` 归 `preview` 用、`EXPAND_MAX` 归 `folder-tree` 用——按使用者分比按"常量"分更准。
- **按行数拆成 3-4 个大模块**：否决。行数不是理由（改动均匀铺开），而且会把互不相干的事塞进同一个文件，等于换了个文件名。
- **把 `st` 拆成几个独立对象**：否决（本次不做）。这才是真正的解法，但它是重写，风险与"拆分"不同量级。
- **模块之间直接 import**：否决。`preview` 要 `listing` 的结果、`listing` 要 `search` 的结果、`search` 要 `folder-tree` 的 ticket，必然成环。经 view 到达则无环。
- **放进 `shared/`**：否决。只有 `astra-files` 用；进 `shared/` 会让 `scripts/sync.sh` 给每个用到的 mod 复制一份，是凭空多出的重复。
