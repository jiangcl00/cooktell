# Cooktell

**现在能用手头的食材做什么菜？** 把库存、食谱、菜单和购物清单连在一起的网页应用，多人实时同步，没网也能用。

*A pantry, recipe, meal-plan and shopping-list web app that answers "what can I cook right now?". Syncs in real time, works offline, in Chinese and English.*

## 功能

- **做菜**：按库存找出能做的和只差一两样的菜，先用快过期的食材；做完自动扣库存。
- **跟着做**：一步一屏的大字步骤，自带计时器，屏幕常亮。
- **健康模式**（可选，每个人自己开关）：估算每道菜的热量、糖、蛋白质、淀粉等，数据来自 USDA FoodData Central、《中国食物成分表》和日本食品标准成分表。
- **菜单**：排一周的菜，算出还缺什么，一键加进购物清单；做完一键扣食材，拖动就能改日期。
- **库存**：输入「鸡蛋 6个、猪肉半斤」就能识别食材、单位、存放位置和大致保质期。
- **拍小票**：识别英文购物小票（Costco、Walmart、T&T 等），核对后入库。识别在设备上完成，照片不上传。
- **购物清单**：多人一起勾选，买完一键入库。
- **离线可用**：改动先存在本机，联网后自动同步；常用操作可以撤销。
- **中英双语**，可以添加到手机主屏幕。

## 技术

- 前端：React、TypeScript、Vite，PWA
- 后端：Supabase（Postgres、行级安全、Realtime）
- 小票识别：[PaddleOCR](https://github.com/PaddlePaddle/PaddleOCR)（PP-OCRv6 tiny，Apache-2.0），在浏览器里运行

```
packages/core/         与界面无关的逻辑：食材、单位、解析、匹配、菜单、数据同步
apps/web/              网页应用
supabase/migrations/   数据库表、权限和函数
.github/workflows/     自动测试和发布
```

## 本地运行

需要 Node.js 20 或更高版本。

```bash
npm install
npm run dev
```

打开 http://localhost:5173 。没有配置 Supabase 时使用本地演示数据。

```bash
npm test          # 逻辑和数据库测试
npm run test:e2e  # 在 Chrome 里点一遍页面，需要已安装 Chrome
```

推送到 `main` 时会自动运行全部测试，通过后才发布。

## 自己部署

1. 在 [Supabase](https://supabase.com) 新建项目，在 SQL Editor 里按编号顺序运行 `supabase/migrations/` 下的文件。
2. 在 Authentication 里：
   - 给 *Magic Link* 和 *Confirm signup* 邮件模板加上验证码 `{{ .Token }}`；
   - 把 Site URL 和 Redirect URLs 设为网站地址；
   - 配置 SMTP，否则验证码只能发给项目成员。
3. Fork 本仓库，把 **Settings → Pages → Source** 设为 **GitHub Actions**。
4. 在 **Settings → Secrets and variables → Actions → Variables** 添加：
   - `VITE_SUPABASE_URL`：项目地址
   - `VITE_SUPABASE_ANON_KEY`：anon 或 publishable key。不要填 secret 或 service_role key。
5. 推送到 `main`，自动测试并发布。

本地连接 Supabase：把 `apps/web/.env.example` 复制为 `apps/web/.env.local`，填上同样两个值。
