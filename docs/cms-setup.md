# 童年有光摄影后台使用手册

[公开摄影展](https://q2671145117-gif.github.io/Childhood-in-Light/) · [管理后台](https://q2671145117-gif.github.io/Childhood-in-Light/admin/)

## 第一次连接自己的云端项目

下列配置由持有 Supabase 和 GitHub 项目权限的人完成一次。所有素材请从虚构样本开始。后台地址可以公开，登录和每一次数据库写入均须通过服务端授权。

1. 在 Supabase 创建 **Free** 组织和项目。选定数据所在区域，把数据库密码保存到自己的密码管理器。从项目设置中记下项目编号（Project Ref）、Project URL 和 **Publishable key**。也支持旧版公开的 anon key。
2. 在 **Authentication → Sign In / Providers** 启用 Email 登录，关闭 **Allow new users to sign up** 和匿名登录。在 **URL Configuration** 把 Site URL 设为上面的管理后台地址。Supabase 托管项目的 Auth 设置需要在控制台设置，仓库本地配置只控制本地服务。
3. 在 GitHub 仓库 **Settings → Secrets and variables → Actions** 设置下表中的值。Supabase 个人账号设置里的 **Access Tokens** 可创建部署令牌。所有私密值只填写在 Secrets 或本机安全环境中。项目的服务端密钥由 Supabase 注入 Edge Function。
4. 在 GitHub **Actions → Deploy Supabase CMS → Run workflow** 选择 `main`。工作流会连接指定项目、应用数据库迁移、建立私有存储桶并部署 `archive` 函数。运行成功后访问 `https://项目编号.supabase.co/functions/v1/archive`，应能读到含 `photos`、`albums`、`children` 的 JSON；新项目允许这些数组为空。
5. 在 Supabase **Authentication → Users → Add user → Create new user** 创建唯一管理员，设置邮箱和强密码并确认邮箱。复制该用户的 UUID，在 **SQL Editor** 执行下面的绑定语句。登录者必须同时在 Auth 和这个单管理员名单中。账号恢复可由项目所有者通过 Supabase 管理界面完成。
6. 在 GitHub **Actions → Deploy to GitHub Pages → Run workflow** 选择 `main`，构建后打开后台，用上一步的邮箱和密码登录。先上传并发布合法示例内容，核实目录和照片可被未登录窗口读取。
7. 在 GitHub 添加变量 `VITE_PUBLIC_ARCHIVE_URL` 指向第 4 步的完整地址，再运行一次 Pages 工作流，即可把前台从示例库切换到自己的档案。即使档案中没有公开照片，首页也会使用独立的默认展片。此后上传、发布、撤回及编辑首页均直接更新云端档案。已打开的前台在重新获得焦点或定时刷新时取回新目录。

| GitHub 存放位置 | 名称 | 值 |
| --- | --- | --- |
| Variables | `SUPABASE_PROJECT_REF` | 项目编号 |
| Variables | `VITE_SUPABASE_URL` | 项目 HTTPS URL |
| Variables | `VITE_SUPABASE_PUBLISHABLE_KEY` | Publishable key 或 role 为 anon 的旧公开 key |
| Secrets | `SUPABASE_ACCESS_TOKEN` | 有权部署目标项目的管理令牌 |
| Secrets | `SUPABASE_DB_PASSWORD` | 目标项目数据库密码 |
| Variables，最后添加 | `VITE_PUBLIC_ARCHIVE_URL` | 该项目的 `/functions/v1/archive` 完整网址 |

```sql
insert into public.cms_admins (user_id)
values ('替换成已创建管理员的UUID'::uuid);
```

也可以在自己的受信电脑通过 Supabase CLI 部署。运行 `supabase login`、`supabase link --project-ref <项目编号>`、`supabase db push` 和 `supabase functions deploy archive --no-verify-jwt`，按终端提示输入凭据。这条路径无需向 GitHub 提供数据库密码和管理令牌。如果网关给函数提供内部地址，部署前运行 `supabase secrets set ARCHIVE_PUBLIC_BASE=https://项目编号.supabase.co/functions/v1/archive` 指定访客可访问的地址。首次设置后会保留现有值。后续部署只运行增量迁移并更新公开函数。只有公开目录及其媒体路由需要允许匿名 HTTP 请求。它们会在服务器按已发布版本逐项过滤。数据库和 Storage 的管理员接口使用经过验证的 Auth 身份和 RLS。

## 上传、整理和发布

1. 在 **上传照片** 选择文件、拖入照片或导入文件夹。队列显示每张照片的缩略图、文件名、尺寸和拍摄日。点击缩略图可放大核对，待导入的照片可单独移除。选择 **摄影来源**，核对旁边显示的目标展厅。选“小小摄影师”时可以暂不关联具体孩子。
2. 填写本批拍摄日期和活动。系统优先采用照片的 EXIF 拍摄日，勾选 **所有照片统一使用此日期** 后才覆盖相机记录。点击 **开始导入** 后，每张照片分别显示处理、上传和保存进度。桌面同时处理最多三张，小屏一次一张。导入结束前保持后台标签打开。失败原因和重试入口位于对应缩略图旁。
3. 导入先保存草稿。处理完成后，已保存的照片会自动退出队列，失败和待处理的重复照片留在队列。在本页仍可调整本批来源、日期、主题或活动，再打开发布核对窗口查看缩略图与已保存的归类。核对所选照片与公开授权，点击对应展厅的发布按钮。队列处理完后可以直接选择下一批，前一批未发布的照片可在草稿箱查看。高清展示图长边上限为 2560 像素，RAW 和原始文件请在本机另存。
4. 先在 **成长小册** 建立需要关联的档案。在 **时光相册** 可调整封面、简介及同日活动；**首页管理**与**写给未来**可独立指定照片。选择允许公开的内容，核对文字和影像的授权，点击发布。标记为“仅管理员”的档案须先修改公开范围；成长册还须明确允许公开昵称检索。后台显示服务器执行结果。可在新建的未登录窗口通过搜索或拍摄日期核实公开结果。
5. **发布记录**可重试失败的操作，或回退仍符合当前授权的成功发布。记录已被编辑时重新审核。**取消发布**立即阻止后续公开媒体读取。访问者已经保存的图片、截图和已经绘制在访客当前屏幕中的画面无法追回。关闭下载按钮只会移除该入口。

### 移动已归档的照片

在全部照片或任一摄影展厅选中一张或多张照片，点击 **移动到**。选择目标展厅时可同时设置摄影者。选择日期相册时才会改变拍摄日期。完成后，现有公开作品的归类随之更新，草稿保留原有的公开范围。移动复用原有照片和图源。

### 重新导入同一文件

- **图库已有**：查看原记录的位置和状态。可以使用已有照片、移动分类，或跳过本次选择。
- **已取消发布**：使用现有档案，在本页整理归类和重新确认公开授权。
- **在回收站**：单张点击 **恢复为草稿**，多张可点击 **批量恢复并导入**。系统沿用原记录与已有图源，缺少的派生文件由本次选择的原文件补齐。恢复后留在草稿中，可以另行选择发布。
- 已彻底清除的档案可以正常导入。原始文件按内容校验，改文件名不会生成第二张照片。

## 更换首页主图和副图

在 **首页管理**选择章节。序章分别有主图、左侧副图（黄色雨靴位置）、右上副图（纱幔位置）；其他章节可独立设置主图和副图。按作品名、活动或日期选片，修改图注、标题、文案、环境光和站内目标链接。**预览实际首页**在管理员会话内加载真实摄影空间和短期签名图源。保存草稿后，确认选中的作品已经发布，再勾选授权并发布本章。空着的配置沿用该图位的默认展片与构图。草稿签名网址应当作为临时私密凭证处理。

## 备份和恢复

- 在 **数据备份** 导出备份包或备份到文件夹。每个备份含当前工作记录、回收站、照片关联与对应的五种派生文件，并记录素材 SHA-256 校验值。下载到加密且受控的磁盘。桌面 Chromium 的文件夹模式逐文件保存；小于 160 MiB 的备份可直接下载 ZIP。
- 从备份包或文件夹恢复会先校验素材再提交档案，已有不同内容的同名素材会阻止恢复。恢复会撤下同标识档案以及随其撤权的关联影像，将恢复的内容保存为私密草稿，保留回收站标记。重新核实授权后再发布。
- 该业务备份覆盖当前照片版本和工作记录。用户账号、数据库角色、旧媒体版本、发布审计历史及服务配置的灾难恢复需要单独保护。需要保留完整历史时，另外使用 Supabase CLI/数据库备份和 Storage 全桶备份。数据库备份本身不含对象文件。请定期在隔离项目演练恢复。 [Supabase 数据库备份](https://supabase.com/docs/guides/platform/backups)
- 长期运行时监控存储用量。替换过的旧媒体为历史回退保留，已中断或尚未完成关联的文件也可能占空间。清理前需要核对工作记录、在线版本和保留的发布历史。

## 免费额度、线路与资料位置

本次核对的官方 Free 方案为每月 0 美元。官方列出的限额包括 500 MB 数据库、1 GB 文件存储、5 GB 出站流量及另计的 5 GB 缓存出站流量、50,000 月活跃用户和 500,000 次 Edge 调用。免费项目连续一周不活跃可能暂停，最多两个活跃项目。恢复需要项目所有者在 Supabase 控制台操作。具体以该组织用量面板及当期条款为准。 [Supabase 定价](https://supabase.com/pricing)

公开媒体每个图源请求都会经过 Edge 权限检查。为及时撤权，媒体使用 `no-store`；规划带宽时应按常规出站预算。每张照片有五个文件，实际容量随尺寸和内容而变。本轮在 Chromium 将仓库 17 张已经压缩过的合法示例图重新导入，85 份派生图共 3,017,762 字节，每张整套约 64–379 KB。真实相机的高分辨率照片可能大很多，另计历史版本和中断上传。可先备份一次样本活动，用素材实际字节数估算自己的容量。在组织的 **Usage** 查看数据库、存储、带宽和函数调用。升级需项目所有者另行决定。

官方区域列表包含东京、首尔、新加坡等区域。此处未进行中国大陆多运营商实测，无法给出当地延迟或稳定性保证。正式导入真实儿童资料之前，请由负责人确定存储区域、访问人、授权用途、跨境传输安排、撤权及保留期限，并在实际园区和家长网络用虚构样本试测。第一阶段只有一个管理员，私密档案由管理员查看。 [官方区域列表](https://supabase.com/docs/guides/platform/regions)

## 本地维护与复验

Node.js 22.18+、Chromium、Docker 和 Supabase CLI 可在本机组成独立测试环境。进入仓库运行 `npm ci`、`supabase start`。本地测试设置放入被 Git 忽略的 `.env.local`。配置本机项目 URL、公开 anon key 和目录 URL，再运行 `npm run dev`。本地 CLI 使用 55321 端口。可在被忽略的 `supabase/.env.local` 中设置 `ARCHIVE_PUBLIC_BASE=http://127.0.0.1:55321/functions/v1/archive`，再运行 `supabase functions serve archive --no-verify-jwt --env-file supabase/.env.local`。也可通过同源 HTTPS 反向代理使用相对媒体路径。仅在回环开发环境下支持 HTTP 图源。

- `npm test` 检查公开权限投影、首页配置、归档与既有功能。
- `npm run build` 类型检查并构建独立的前后台入口。管理入口的客户端只接受 publishable 或 anon key。
- `node scripts/cms-media-check.mjs` 在 Chromium 合成影像并验证 100 张照片处理、旋转、日期和元数据清除。
- `npm run test:browser` 在运行的前台上回归开场、正反向滚动、照片浏览以及移动端布局。
- 在全新本地 Supabase 测试库中运行下方 SQL 回归。用例在同一事务中插入虚构资料并回滚，含允许名单、Storage、失败发布、撤权、回退及恢复断言。需要空的管理员名单以建立测试身份。

```sh
docker exec -i supabase_db_childhood-in-light psql -U postgres -d postgres -X -q -v ON_ERROR_STOP=1 < supabase/tests/cms_security.sql
```

媒体写入和签名预览集中在 `src/admin/privateStorage.ts`，公开读取集中在 `supabase/functions/archive/privateStorage.ts`。迁移到其他对象存储时还需要替换数据库对派生图齐备性的检查，并迁移对象权限。公开文档格式和 URL 约定见[公开目录协议](public-catalog.md)。
