# 童年有光 · Childhood in Light

从木廊里跑出去的阿木，到水面上一只刚放下的纸船。这个简体中文影像展把老师拍到的童年和孩子自己看见的世界放在一起。摄影展、日期相册和成长记录共享同一组作品。公开展览使用合成影像，昵称、署名、拍摄日期与故事均为虚构。

[进入正式展览](https://q2671145117-gif.github.io/Childhood-in-Light/) · [尼康 Z5II 专题现场研究](docs/v2-reference.md) · [本版艺术设计](docs/art-direction.md) · [V2.1 开场与滚动](docs/v2.1-motion.md)

## 浏览展览

| 入口 | 观看方式 |
| --- | --- |
| 首页 `/` | 开场可选片、连续放映或查看原幅。随滚动看同一天的两个机位，为一段成长记忆选择日期，再看「写给未来」。 |
| 周老师的镜头 `/teacher` | 在暗场中观看人物、活动、生活与小创作。可按类别与主题检索，也可改用列表。 |
| 小小摄影师 `/young-photographers` | 观察孩子拍到的局部与完整照片，按摄影者、主题或日期组合筛选。 |
| 时光相册 `/albums` | 从年、月定位拍摄日。日期详情 `/albums/:id` 包含当天的所有作品，可切换拍摄来源。 |
| 成长小册 `/growth` | 从 `/growth/:id` 查看孩子的出镜照片、成长故事、愿望与寄语，也能去看孩子自己拍的作品。 |
| 写给未来 `/#future` | 阅读结尾的信，打开云图对应的拍摄日或摄影者作品。 |

右上角「展览目录」可直接前往各个展厅。点开作品可查看署名、全屏欣赏或切换到关联短片。灯箱支持键盘方向键、Esc 和触摸横滑。系统减少动态效果设置保留原幅、正文和操作。空间转场由 GSAP ScrollTrigger 驱动，链接和照片展开使用浏览器支持的 View Transitions。网站使用原生滚动和本地字体回退。

## 运行与检查

使用 Node.js 22.18 或更高版本。进入仓库后运行以下命令。

```bash
npm ci
npm run dev
```

开发入口是 `http://localhost:5173/`。Vite 监听 `0.0.0.0:5173`。执行 `npm test` 检查数据与媒体关系，执行 `npm run build` 做 TypeScript 检查并生成静态站点。用 `npm run preview` 可预览构建后的 `/Childhood-in-Light/`。

开发服务运行时执行 `npm run test:browser`。脚本通过 Playwright Core 使用本机 Chromium。可用 `CHROMIUM_PATH` 指定浏览器，`BASE_URL` 指定待测站点（包括部署子路径），`ARTIFACT_DIR` 指定截图目录。

## 媒体与数据

- `src/data/mock.ts` 保存示例记录，`src/data/index.ts` 统一按拍摄日排序及查询。每张照片有自己的 ID。摄影者由 `photographerType` 和 `photographerId` 标注，被摄作品的创作者用 `creatorId`，出镜人物用 `subjectIds`。同一条记录可出现在作品集、当天相册和个人小册。
- 原图写入宽高与替代文字。可选 `srcSet` 提供响应式图源，`originalSrc` 提供高清版本，`ambientSrc` 和 `focusSrc` 提供环境和散焦缩图。普通作品按原幅展出。为开场专门创作的影像可以用 `openingCrop` 指定入场取景，灯箱始终展示完整构图。短片可填写 `video` 的片源、海报、字幕与说明，在看图时按需播放。
- 《追风的下午》由 OpenAI ImageGen 根据文字原创生成。木廊、人物与纸风车均为虚构，原幅为 1672 × 941，另有 768 像素宽的响应式版本及两张散焦副本。《雨停以后》提供竖幅日常静物，《红顶小巴士》提供另存高清原图的手工作品范例。
- 全站 16 幅示例摄影通过本域提供。公开仓库仅收录获准使用的示例素材。服务端上传、授权与私有存储可按 `ArchiveRepository` 和 `PhotoStorage` 接口另行接入。

## GitHub Pages 与回退

仓库的 Pages Source 为 **GitHub Actions**。推送至 `main` 会自动执行 **Deploy to GitHub Pages**，安装锁定依赖、测试并构建，发布 `dist/`。也可以从 Actions 页面手动运行该工作流。生产基路径由 Vite 提供，构建为所有栏目、日期相册和个人小册生成静态入口，使深链接和刷新都能保留路由与筛选条件。

本轮重制前的代码、素材及依赖锁定在 `pre-v2.1`（`b673c89`）。在独立分支从该标签检出即可还原原版。若要回退正式站，将验证过的恢复提交合入 `main`，沿用同一发布流程。[重制前的完整版本](https://github.com/q2671145117-gif/Childhood-in-Light/tree/pre-v2.1)

[开发约定](AGENTS.md)
