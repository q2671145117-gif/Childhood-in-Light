# 童年有光 · Childhood in Light

把今天，寄给长大的你。

《童年有光》是一座简体中文的数字童年摄影美术馆。V1.1 从一张原幅作品开始，沿老师与孩子各自的视角、按拍摄日归档的相册和个人成长小册继续浏览。网站里的影像为项目独立生成的合成示例，昵称、署名、日期和文字记录均为虚构。

首页把清晰照片放在由同一幅作品生成的散焦光影之前，缩图可手动选片，也可主动开启和暂停连续放映。「同一天，两种目光」借滚动改变两张照片的大小、距离与清晰度，向上滚动可回看交接。「写给未来」保留原有云图与四行文字，纸飞机越出照片边缘，在观众经过时向远处滑行。

全站使用系统无衬线字体，按设备回退到可用的简体中文字库。浏览时无需下载额外字体文件。

[浏览正式网站](https://q2671145117-gif.github.io/Childhood-in-Light/) · [长期艺术设计规范](docs/art-direction.md) · [V1.1 动效研究与维护](docs/v1.1-motion.md) · [V0.2 设计调研](docs/v0.2-design-research.md)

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

V1.0 的正式发布标签保留在仓库中，可据此恢复升级前的源代码及锁定依赖。 [V1.0 回退版本](https://github.com/q2671145117-gif/Childhood-in-Light/tree/v1.0)

构建会为各页面、日期相册和成长详情生成静态入口，直接打开或刷新时保留链接中的筛选条件和锚点。发布内容使用当前项目的虚构记录和合成示例影像。

## 页面与交互

| 页面 | 入口 | 可以做什么 |
| --- | --- | --- |
| 首页 | `/` | 手动切换主展作品或开启连续放映，对照同一天的拍摄视角，进入最近三本相册，阅读写给未来的信 |
| 周老师的镜头 | `/teacher` | 按作品类别与主题组合筛选、切换网格与列表，分别查看摄影者、作品作者和出镜人物 |
| 小小摄影师 | `/young-photographers` | 按小摄影师、拍摄日期与主题组合筛选，阅读孩子自己的描述 |
| 时光相册 | `/albums` | 按年、月跳转，切换拍摄来源，由日期进入 `/albums/:id` |
| 成长小册 | `/growth` | 进入 `/growth/:id` 阅读愿望、寄语、成长记录与出镜照片，也可转到孩子自己拍的作品 |

点击图片可按自然比例放大并进入全屏浏览。方向键切换，Esc 关闭，手机支持横向滑动。启用系统的减少动态效果后仍可使用照片、筛选及导航，空间过渡随之缩减。

## 数据与后续接入

- `src/data/types.ts` 定义照片、孩子与日期相册，以及异步读取接口 `ArchiveRepository` 和图片存储接口 `PhotoStorage`。
- `src/data/mock.ts` 维护模拟记录。每张图只建一条照片记录。使用 `photographerId` 和 `photographerType` 署名，用 `creatorId` 表示被摄手工或画作的作者，用 `subjectIds` 关联出镜人物。
- `ambientSrc` 与 `focusSrc` 分别引用作品的环境色和散焦预览。两项均为可选字段。当前 15 幅示例的 30 张 WebP 派生图合计 61,944 字节，存放于 `public/exhibit/atmosphere/`。维护新作品时可先只填原图。
- 照片记录可用 `srcSet` 提供尺寸不同的展示图，用 `originalSrc` 为全屏观看提供高清来源。可选的 `video` 字段保存片源、封面和字幕。配置短片的作品由观众在照片浏览器内主动打开，当前示例展览使用静态照片。
- `src/data/index.ts` 集中处理查询、筛选与拍摄日排序。相册封面通过照片 ID 引用，数量由照片记录计算。未来接入 CloudBase 时，实现读取接口，在应用启动时获取三组记录，交给 `createArchive` 构建查询对象，再向页面提供该对象。
- `ArchiveData.futurePhotoId` 指定「写给未来」中与纸飞机配对的照片。调整首页策展顺序或相册记录时，信笺仍可引用同一张云图。
- `src/pages/` 包含页面，`src/components/` 包含共用放大浏览器等组件。滚动场景由 GSAP 和 ScrollTrigger 随应用打包，在本域加载。页面、导航和全屏看图使用 React、TypeScript、React Router、Vite、Lucide 和原生 CSS。
- `public/photos/` 中的 WebP 为虚构摄影示例。用户提供的原始参考照片只用于观察构图、光影与情感，未进入网站或仓库。正式上传、访问权限、同意管理及云端后台属于后续阶段。
- 竖幅示例《雨停以后》和信笺的纸飞机均由 OpenAI ImageGen 根据文字描述生成。《雨停以后》以 768 × 1152 WebP 存档，纸飞机是 720 × 467 透明 WebP。去除附加图像元数据后随示例发布。纸飞机只用于信笺构图。
- V1.0 新增的《红顶小巴士》是独立生成的纸板手工静物示例。展墙使用 768 × 512 WebP，看图时按需加载 1536 × 1024 原图。虚构记录分别标注手工作者阿木和摄影者周老师。

工程约定见 [AGENTS.md](AGENTS.md)。
