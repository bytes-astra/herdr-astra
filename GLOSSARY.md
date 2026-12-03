# Herdr T3

Herdr App 的一套布局，让人同时开着很多 agent，只看需要他的那几个。

## 来自 Herdr

**Space**：
在某一台机器上打开的一个 Project，里面有若干标签。
_Avoid_: workspace、工作区；不要把 Space 叫成 project

**Project**（T3 Code 的概念）：
某一台机器上的一个文件夹记录。Space 关掉后它还在，New 能在原机器、原文件夹上重开它。
_Avoid_: 书签、bookmark

**Agent**：
向 Herdr 报告状态（working、blocked、done、idle）的终端程序。
_Avoid_: thread（T3 Code 的叫法）、session

**子 agent**：
由另一个 agent 启动的 agent，列在父级下面。
_Avoid_: child、worker

**顶层 agent**：
不是子 agent 的 agent。

**程序**：
不报告状态的终端程序，如 lazygit、vite。
_Avoid_: tool、app

**机器**：
`hc machine` 管理的一台计算机，本机或通过 ssh 连接的远程机器。
_Avoid_: host、server

## 侧栏

**Inbox**：
按注意力组织的侧栏：需要你的 agent 是上方的卡片，其余收进底部的收纳区。
_Avoid_: Focus（旧名）、通知

**Lists**：
按 Space 组织的侧栏，由 Spaces 和 Agents 两个列表组成。
_Avoid_: 列表模式

**卡片**：
Inbox 上方代表一个 agent 的条目（或一个声明了 `inbox: true` 的 mod pane）。

**收纳区**：
Inbox 底部可折叠的分组：Working、Snoozed、Settled。
_Avoid_: drawer、文件夹

**Pinned**：
被置顶的 agent 所在的分组，保留人排的顺序；Inbox 和 Agents 列表共用一份置顶。

## 状态

**当前查看的 agent**：
焦点所在窗格里的 agent。
_Avoid_: 当前 agent、选中的 agent

**未读的 done**：
已 done、但人还没看过的 agent，显示为圆点。

**Settle**：
人把结束的 agent 收起；它一有新工作就自动回来。
_Avoid_: archive、dismiss、完成

**Snooze**：
把不需要你的 agent 藏到人选的时间；到点回到原位，标为 Woke。
_Avoid_: 稍后提醒、mute

**Woke**：
刚从 Snooze 醒来、人还没看过的标记。

## 位置和入口

**Home**：
收起当前查看的 agent 后的落脚点，一个不属于任何 Project 的隐形 space，里面只放一样东西（一个 mod 或一个 shell），不放 agent。
_Avoid_: dashboard、首页

**Settings**（布局设置）：
布局自己的设置页，和 Herdr 的 Settings 分开；只收因人而异的偏好（见 ADR 0009）。
_Avoid_: preferences、config、T3 settings

**Go to**：
`cmd-p` 打开的跳转面板，每个窗格一行。
_Avoid_: picker（mod 名）；Search 是 Inbox 的行内搜索

**Clean up**：
侧栏底栏垃圾桶图标和 `cmd-shift-r` 打开的回收对话框：当前标签之外已 Settle 的顶层 agent（**Settled**）和停在提示符的空 shell（**Idle shells**）分为两块独立折叠，可分组、逐行或一键关掉；所在 space 已没有在工作的 agent、却还在运行的程序（Left behind）各是一张卡片，可以跳过去或单独停掉；还有 agent 在工作的 space 里的程序算在用，不放进来。
_Avoid_: Close idle、Clear、Running、Background（旧名）；回收站、Trash（关掉的终端不能恢复）

**Action**：
详情 Actions 行里的一条命令，在新标签或分屏里运行。
_Avoid_: task、script

**space 面板**：
窗口右侧唯一的面板，由文件标签和通用 Files 标签组成，布局给了 `changes` 槽位时还有 Herdr 自带的 Changes 标签。内容跨终端标签跟随 space；开关、放大、标签列表和当前项按 space 各记，宽度全窗口一份。隐藏保留，关闭释放。
_Avoid_: 侧边面板、panel 栏

**导航列**：
space 面板一个标签里内容右边的那一列：列头加文件树。Files 记自己的宽度和开关。
_Avoid_: aside、侧栏、文件栏

**Files**：
space 面板里共用的只读文件树与预览；每个文件一个标签，通用 Files 标签显示整宽树。
_Avoid_: 文件浏览器、file explorer
