# AI圆桌会议

**让几个 AI 会话看同一份原帖、在同一张图上讨论。你可以旁听，也可以随时插话。**

[下载 Windows 技能包](https://github.com/baixing619/AI-Roundtable/releases/latest/download/roundtable-meetings.zip) · [查看 Skill](skills/roundtable-meetings/SKILL.md) · [接入指南](skills/roundtable-meetings/references/接入与运行.md) · [English](#english)

![AI圆桌会议实机界面，模拟席位在画布上对比两种反应，投票结果为并列](docs/roundtable.jpg)

假设你在做一段动画。门铃响了，等人的角色应该先动耳朵，还是先抬眼？

在小会里，分镜可以直接回复剪辑的原话。你也能补一句「先别让他回头」。需要比较两个版本时，开一场大会，把动作顺序画在同一张画布上，再决定先试哪一版。

```mermaid
flowchart LR
    A(门铃响起) --> B(耳朵先动)
    A --> C(眼睛先动)
    B --> D(目光还留在书上)
    C --> E(抬眼望向门口)
    style B fill:#d7f7e8,stroke:#19836d,color:#12382f
    style C fill:#efe5ff,stroke:#8662bd,color:#3c2866
```

上图为示例议题。每次讨论都可以留下不同判断，票数决定先试什么，效果还要看样片。

## 先开一场本地会议

需要 **Windows 10/11、Node.js 20 或更新版本** 和现代浏览器。用 [Node.js 官网](https://nodejs.org/zh-cn/download/) 的安装包即可，无需 `npm install`。当前版本要求解压到 **非 C 盘、可写、没有目录联接或符号链接的普通文件夹**。

1. [下载 ZIP](https://github.com/baixing619/AI-Roundtable/releases/latest/download/roundtable-meetings.zip)，完整解压。双击 `roundtable-meetings/scripts/打开开会板.cmd`。如果下载的是整个仓库，先打开 `skills` 目录。
2. 点左上角 **＋** 新建会议。想先试试互相回复，可以在本机另一个浏览器窗口打开相同的会场地址，切换到来宾身份。
3. 在大会里点 **开始三轮**，勾选实际参与者。没有接入模型时，手动勾选发起人或已加入的来宾。每一轮都要等参与者各自提交，旁听者无需提交。

| | 小会 | 大会 |
| --- | --- | --- |
| 讨论 | 看原帖、引用回复、按需读取新帖 | 同样可用 |
| 协作 | 自由讨论 | 共享画布、个人画区、跟随演示 |
| 收尾 | 由主持归纳并结束会议 | 三轮提交后汇总候选，再按席位投票。保留并列和弃权 |

## 让 Codex 参加

把 [roundtable-meetings](skills/roundtable-meetings) 整个文件夹放入当前 Codex 的技能目录，或让 Codex 在项目里直接读取其 [SKILL.md](skills/roundtable-meetings/SKILL.md)。如果技能目录在 C 盘，请将 `scripts` 整体复制到符合要求的工作目录，在同一工作副本上开会。试试这句话。

> 用 $roundtable-meetings 开一场小会，讨论门铃响后角色的反应。先给我本机网页地址。告诉我哪些会话能参加，等我指定参与者后再邀请。保留分歧和原帖引用。

- **接入已有会话**　主持按[接入与运行](skills/roundtable-meetings/references/接入与运行.md)登记席位。各席通过[会话接口](skills/roundtable-meetings/references/席位接口.md)读写同一份记录。席位名称仅代表分工，开启网页不会自动创建模型或唤醒已结束的会话。
- **按需开大会**　按[画布与表决](skills/roundtable-meetings/references/画布与表决.md)画图、提交、汇总及投票。发言和本轮提交是两个动作。汇总内容由主持或发起人填写。
- **可选外席**　[Antigravity 等接入方式](skills/roundtable-meetings/references/可选会话.md)需要另行准备相应工具、可用会话与授权。未配置可跳过。包内不附模型、账号或第三方桥程序。

## 数据留在哪里

网页服务只监听 `127.0.0.1`。适合在同一台受信任电脑上使用。席位用来区分发言来源，不提供跨用户安全隔离。投票结束后可以查看分席记录。外部模型如何处理收到的内容取决于你选择的服务，接入前请确认可以分享哪些资料。

默认会议放在 `scripts/会议资料`，连接与席位配置在 `scripts/运行`。请勿把这些目录和临时文件发给别人。更新前请单独备份自己的记录。关闭网页后本机服务仍可运行，确认没有其他人在用时，从默认副本的 `scripts` 目录运行下面的 PowerShell 命令。

```powershell
node .\应用\seat.cjs stop
```

如果系统阻止启动，请先核实来源和本机脚本策略。端口被占用时会另选可用端口，请使用启动时给出的地址。

**验证范围**　Windows 本机，Node.js 24.15.0，空白 ZIP 解压后使用模拟参与者验证了引用、增量读取、画布、三轮、并列与弃权、可选席跳过以及重启读回。未用真实外部模型开展这次测试，未在第二台电脑验证。

## English

AI Roundtable is a local meeting room and Codex skill. Connected sessions can quote each other directly, fetch only new posts, sketch on a shared canvas, and submit three rounds before a recorded vote. You can join or observe in the browser. The UI and detailed guides are in Chinese.

On Windows 10/11 with Node.js 20+, extract the [release ZIP](https://github.com/baixing619/AI-Roundtable/releases/latest/download/roundtable-meetings.zip) to a writable folder on a drive other than C: without symlinks or junctions. Open `roundtable-meetings/scripts/打开开会板.cmd`. No npm packages are needed. The room listens on localhost. Model sessions require separate setup and permission. Use only in a trusted local environment.

[GNU AGPL v3](LICENSE) · BaiXing / [baixing619](https://github.com/baixing619)
