# 童年有光 · Childhood in Light

把今天，寄给长大的你。

《童年有光》是一个简体中文的个人摄影与成长档案。V0.3 以单张主展照片开启首页，串联老师的精选影像、孩子自己拍的照片、按拍摄日整理的相册，以及个人成长小册。当前 14 张摄影风格示例均为项目独立生成的合成图像。两位孩子的昵称、摄影署名、日期与文字记录均为虚构。

桌面从举起小飞机的全景进入展览，手机从花丛中的笑脸开始。两种屏幕均可选择四幅主展作品。展墙的色光与小图取自原作品，叶影来自单独生成的透光素材。

V0.2 的视觉观察、案例来源和页面取舍见[设计调研](docs/v0.2-design-research.md)。

## 启动开发预览

需要 Node.js 22.18 或更高版本及 npm。进入仓库根目录后运行：

```bash
npm ci
npm run dev
```

本机浏览器打开 `http://localhost:5173/`。开发服务监听所有网络接口并固定使用 5173 端口。

## 检查与构建

```bash
npm test
npm run build
npm run preview
```

单元测试检查媒体文件、人物角色、跨相册引用和日期排序。构建先执行严格 TypeScript 检查，然后将静态文件写入 `dist/`。生产构建和生产预览使用 `/Childhood-in-Light/` 子路径，预览端口以终端输出为准。

开发预览运行期间，可在另一个终端执行浏览器检查：

```bash
npm run test:browser
```

脚本使用 Playwright Core，自动寻找本机 Chromium 或 Chrome。自定义浏览器路径可设置 `CHROMIUM_PATH`，自定义站点地址可设置 `BASE_URL`。通过 `ARTIFACT_DIR=/tmp/childhood-preview npm run test:browser` 保存桌面及手机截图。

## GitHub Pages 部署

在 GitHub 仓库的 **Settings → Pages → Build and deployment → Source** 中选择 **GitHub Actions**。推送到 `main` 后，**Deploy to GitHub Pages** 工作流会安装锁定依赖、运行测试、构建并发布 `dist/`。首次启用后，也可以在 **Actions** 中选择该工作流并从 `main` 手动运行。

构建会为各页面、日期相册和成长详情生成静态入口，直接打开或刷新时保留链接中的筛选条件和锚点。发布内容使用当前项目的虚构记录和合成示例影像。

## 页面与交互

| 页面 | 入口 | 可以做什么 |
| --- | --- | --- |
| 首页 | `/` | 切换主展照片，浏览横幅、竖幅和日常静物，翻看两个视角，进入最近三本相册，阅读写给未来的信 |
| 周老师的镜头 | `/teacher` | 按六种主题筛选精选照片，分别查看摄影署名、作品作者和出镜人物 |
| 小小摄影师 | `/young-photographers` | 按小摄影师、拍摄日期与主题组合筛选，阅读孩子自己的描述 |
| 时光相册 | `/albums` | 按年、月跳转，切换拍摄来源，由日期进入 `/albums/:id` |
| 成长小册 | `/growth` | 进入 `/growth/:id` 阅读愿望、寄语、成长记录与出镜照片，也可转到孩子自己拍的作品 |

点击画廊中的图片可按自然比例放大。方向键切换，Esc 关闭，手机支持横向滑动。系统开启减少动态效果时，入场动画和过渡随之缩减。

## 数据与后续接入

- `src/data/types.ts` 定义照片、孩子与日期相册，以及异步读取接口 `ArchiveRepository` 和图片存储接口 `PhotoStorage`。
- `src/data/mock.ts` 维护模拟记录。每张图只建一条照片记录。使用 `photographerId` 和 `photographerType` 署名，用 `creatorId` 表示被摄手工或画作的作者，用 `subjectIds` 关联出镜人物。
- `src/data/index.ts` 集中处理查询、筛选与拍摄日排序。相册封面通过照片 ID 引用，数量由照片记录计算。未来接入 CloudBase 时，实现读取接口，在应用启动时获取三组记录，交给 `createArchive` 构建查询对象，再向页面提供该对象。
- `src/pages/` 包含页面，`src/components/` 包含共用放大浏览器等组件。项目使用 React、TypeScript、React Router、Vite、Lucide 和原生 CSS。
- `public/photos/` 中的 WebP 为虚构摄影示例。用户提供的原始参考照片只用于观察构图、光影与情感，未进入网站或仓库。正式上传、访问权限、同意管理及云端后台属于后续阶段。
- 竖幅示例《雨停以后》由 OpenAI ImageGen 根据文字描述生成，未使用参考照片。原图为 1024 × 1536，等比例转换为 768 × 1152 WebP，剥离了附加图像元数据。画面中的雨靴、雨伞和门口场景均为虚构。
- 首页信笺的纸飞机由 OpenAI ImageGen 根据文字描述生成，去除多余透明边距后转为 720 × 467 透明 WebP。它只用于首页装饰，摄影档案仍有 14 张示例照片。

长期美术与开发约定见 [AGENTS.md](./AGENTS.md)。
