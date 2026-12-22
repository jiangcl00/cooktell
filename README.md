# Cooktell

**我现在能用家里的东西做什么菜？** —— 一个围绕这个问题的「库存 · 食谱 · 购物清单」应用，以家庭为单位实时同步。

```
        ┌──────── 决定哪些能做 ────────┐
        │                              ▼
     库存 ◀── 买到的入库 ── 购物清单 ◀── 缺的加入 ── 食谱
        ▲                                             │
        └──────────── 做完了，自动扣减 ────────────────┘
```

- **做菜**：按库存给所有菜打分——「能做」「差一两样」「全部」；用到快过期食材的菜排在前面。打开一道菜可以调份量、看缺什么、一键把缺的加进购物清单，做完点「做完了」按份量扣库存（优先扣最早过期的那批，数字可改）。
- **库存**：一个输入框一次加好几样（`鸡蛋 6个、猪肉半斤、可乐330ml`），自动识别食材、单位、存放位置和大致保质期；同一种食材会自动合并（斤/克/个之间会换算）。用完的东西进「已用完」，一键加入购物清单。
- **购物**：在超市买到就勾上，家人手机上立刻看到「谁买到了」；回家点「入库」，已买的全部进库存。两个人同时点入库也不会重复入库。
- **没信号也能用**：超市地下室没网照样勾选、加东西、入库；改动先存在手机上，右上角显示「离线 · N 项待同步」，一联网自动发出去。没网时打开 App 也能看到上次同步的数据。
- **家庭**：邀请链接/邀请码加入；「调味料默认有」「葱姜蒜默认有」等偏好全家共享；中英双语，中文优先。

内置 28 道家常菜（番茄炒蛋、麻婆豆腐、可乐鸡翅……）和约 110 种食材（中英文名 + 常见别名，如 西红柿=番茄、生抽=酱油），也可以添加自家菜谱。

---

## 架构

```
cooktell/
├─ packages/core/         平台无关的 TypeScript：将来 iOS/Android 直接复用
│  ├─ src/catalog.ts      食材库（别名、默认单位、每个/每根大约多少克、保质期）
│  ├─ src/units.ts        单位与换算（克/斤/两/个/根/瓶…）
│  ├─ src/parse.ts        「鸡蛋两个」「500g pork」这类自由输入的解析
│  ├─ src/match.ts        三向联动的核心：库存→能做什么、缺什么→清单、清单→入库、做完→扣减
│  ├─ src/recipes.ts      内置菜谱（中英）
│  ├─ src/i18n.ts         界面文案（中/英）
│  └─ src/repo/           数据层：同一个接口两种实现
│     ├─ local.ts         本地演示模式（浏览器存储 + 多标签页即时同步）
│     └─ supabase.ts      云端模式（Supabase Postgres + Realtime 实时推送）
├─ apps/web/              React + Vite 的网页 / PWA（可“添加到主屏幕”）
├─ supabase/migrations/   数据库表、行级权限（RLS）、原子操作函数
└─ .github/workflows/     推送到 main 自动构建并发布到 GitHub Pages
```

### 为什么是 GitHub Pages + Supabase

GitHub Pages 只能托管**静态网页**，本身做不了多人实时同步——所以前端放 GitHub Pages（免费、够用），数据和实时同步交给 **Supabase**（托管的 Postgres + 登录 + Realtime，免费档足够一个家庭用）：

- **家庭隔离**：每张表都开了行级安全（RLS），只能读写自己所在家庭的数据；匿名访问一律拒绝。
- **实时同步**：每台设备订阅自己家庭的数据变更（Postgres → Realtime → WebSocket），A 改了 B 立刻看到；手机切回前台或网络恢复时会自动补齐。
- **并发不打架**：数量变化走数据库里的原子函数（`bump_inventory` / `intake_items` / `cook_recipe`），两个人同时点「+1」结果是 +2 而不是互相覆盖；入库按购物项去重，同时点也只入一次。编辑表单只提交改过的字段。
- **界面不卡**：所有操作先在本地乐观更新，再发服务器；服务器回包或 Realtime 回声按 `updated_at` 合并，旧消息不会覆盖新数据。
- **离线队列**：每个改动先进本机队列（存在 localStorage，关掉 App 也不丢），按顺序逐条发送；没网、超时、登录过期就留在队列里，等联网 / 切回前台 / Realtime 重连 / 退避定时器时重发。每个改动带一个唯一编号（op id），数据库里的原子函数用 `client_ops` 表记住已经执行过的编号——回包丢了重发、两个标签页同时重发，都只生效一次；新增用客户端生成的 id + `ON CONFLICT DO NOTHING`，修改和删除本身就可以重复执行。服务器明确拒绝的改动（比如东西已被家人删掉）会被撤销并提示。
- **多端互通**：Web、将来的 iOS/Android 都连同一个 Supabase 项目、用同一套 `@cooktell/core`，数据天然互通。

> 国内访问提示：`github.io` 和 `supabase.co` 在中国大陆一般能打开，但可能偏慢或偶尔不稳。先这样用没问题；如果以后家人主要在国内且觉得慢，可以把前端换到国内静态托管、把 Supabase 自建到国内云服务器（Supabase 是开源的，表结构和代码都不用改）。

---

## 本地运行

需要 Node.js 20+。

```bash
npm install
```

```bash
npm run dev
```

打开 http://localhost:5173 。没有配置 Supabase 时自动进入**本地演示模式**（带一份示例库存），同一浏览器开两个标签页就能看到即时同步的效果。

```bash
npm test
```

测试包括：解析/换算/匹配/入库/扣减的单元测试；离线队列测试（断网、App 重启、回包丢失、服务器拒绝、两个标签页共用队列）；以及把 `supabase/migrations` 跑在真实 Postgres（PGlite）里、模拟多个用户验证 RLS 隔离、原子函数和重放去重的数据库测试。

---

## 上线：Supabase + GitHub Pages（约 15 分钟）

### 1. 建 Supabase 项目
1. 在 [supabase.com](https://supabase.com) 新建项目（Region 选离家人近的，例如 Singapore / Tokyo）。
2. **SQL Editor** → 依次粘贴并运行 [`0001_init.sql`](supabase/migrations/0001_init.sql) 和 [`0002_offline_ops.sql`](supabase/migrations/0002_offline_ops.sql)（都可重复运行；以后有新的迁移文件也按编号顺序运行）。
3. **Authentication → Emails**：把 *Magic Link* 和 *Confirm signup* 两个模板里加上验证码 `{{ .Token }}`，例如：`你的 Cooktell 验证码：{{ .Token }}`（App 用 6 位验证码登录，网页和手机 App 一样好用；邮件里的链接也能直接登录）。
4. **Authentication → URL Configuration**：Site URL 填 `https://<你的GitHub用户名>.github.io/cooktell/`，Redirect URLs 加上它和 `http://localhost:5173`。
5. **Project Settings → API**：记下 Project URL 和 anon（或 publishable）key。
6. Supabase 自带的发信服务每小时只能发很少几封，家里几个人够用；人多了在 Authentication → SMTP 配自己的发信邮箱。

### 2. 发布到 GitHub Pages
1. 在 GitHub 新建仓库 `cooktell`，把本目录推上去（`main` 分支）。
2. 仓库 **Settings → Pages → Source** 选 **GitHub Actions**。
3. 仓库 **Settings → Secrets and variables → Actions → Variables** 新建：
   - `VITE_SUPABASE_URL` = Project URL
   - `VITE_SUPABASE_ANON_KEY` = anon / publishable key（这个 key 本来就是公开给前端用的，数据靠 RLS 保护）
4. 推送到 `main` 后 Actions 自动测试、构建、发布，地址是 `https://<用户名>.github.io/cooktell/`。

本地连云端调试：把 `apps/web/.env.example` 复制成 `apps/web/.env.local` 填上同样两个值。

### 3. 全家用起来
1. 第一个人登录 → 创建家庭 → 在「家庭」页复制邀请链接发到家庭群。
2. 家人点链接 → 用自己的邮箱登录 → 自动进入同一个家庭。
3. 手机浏览器里「添加到主屏幕」，用起来就像 App。

---

## 下一步：iOS / Android

数据层和业务逻辑已经与界面分离（`packages/core` 不依赖浏览器），两条路都能走：

| 方案 | 做法 | 适合 |
|---|---|---|
| **Capacitor 打包**（推荐先走） | 把现在的网页原样包成 iOS/Android App，上架应用商店；以后加推送、扫码等原生能力 | 最快上架，一套界面三端共用 |
| **Expo / React Native** | 复用 `@cooktell/core`（匹配、换算、解析、Supabase 同步、文案），只重写界面 | 想要更原生的手感时 |

两种方式都连同一个 Supabase，和网页版数据实时互通。

## 后续可以做的
- 扫码/拍小票批量入库、按菜谱规划一周菜单
- 推送提醒：食材快过期、家人更新了购物清单
- 做菜记录统计（`cook_log` 表已经在记录）
