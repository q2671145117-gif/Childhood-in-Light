# 童年有光 · Childhood in Light

> **gpt63-evaluation 独立试展**　[下载断网前台](https://github.com/q2671145117-gif/Childhood-in-Light/raw/refs/heads/gpt63-evaluation/docs/evaluation/preview.zip) · [改版对照、录屏与测试](docs/evaluation/) · [隔离后台](scripts/evaluation/)
>
> 此分支未部署。下方正式网站与正式后台仍指向线上版本。

一座可以沿着光走进去的童年摄影展。用普通滚轮、触摸或底部章节导航穿过照片之间的距离。近处会散焦，远处会接近，清晰的位置跟随来访者；向上滚动可以沿原路返回。

[打开正式网站](https://q2671145117-gif.github.io/Childhood-in-Light/) · [三项参考案例与 12 种效果的实测](docs/v3-reference.md) · [展览与开发说明](docs/art-direction.md)

[双摄影展厅原版移植、同步录屏与逐帧验收](docs/exhibitions/original/README.md)

## 浏览

| 页面 | 入口 |
| --- | --- |
| 童年记忆空间 | 开场、两种目光、时光、成长和写给未来在 `/`，可直接访问 `/#future` 等章节。 |
| 周老师的镜头 | `/teacher`。区分照片的拍摄者、作品创作者与出镜人物，支持筛选、展墙和普通列表。 |
| 小小摄影师 | `/young-photographers`。只收录孩子自己拍摄的作品，可按摄影者、主题和日期筛选。 |
| 时光相册 | `/albums` 与 `/albums/:id`。通过年份、月份选择具体拍摄日，查看当天完整照片。 |
| 成长小册 | `/growth` 与 `/growth/:id`。阅读个人手记，查看关联照片和自己拍的作品。 |

照片可以放大、全屏、按左右方向键或用触摸换片。Esc 和关闭按钮返回原来的位置。减少动态效果设置下，首页显示可读的原幅与章节链接。

## 本地开发

需要 Node.js 22.18 或更新版本。

```sh
npm ci
npm run dev
npm test
npm run build
npm run test:browser
```

开发服务固定监听 `0.0.0.0:5173`。构建产物位于 `dist/`，正式站基路径为 `/Childhood-in-Light/`。浏览器回归使用 Chromium，可用 `CHROMIUM_PATH` 指定可执行文件、`BASE_URL` 指定含基路径的待测版本、`ARTIFACT_DIR` 指定截图目录。推送至 `main` 会触发现有 GitHub Pages 工作流。上一版代码与资源保存在 `pre-v3.0`。

## 内容与授权

公开作品、昵称、日期与故事是合成示例。新增《把光捧一会儿》由 OpenAI ImageGen 根据独立文字提示创作，仅呈现虚构的小手、薄布和自然光，原幅 1024 × 1536。真实儿童照片和身份信息留在受控环境中。

Depth Scroll Effects 的距离和焦带算法，及 Atmospheric Depth Gallery 的环境着色器按 MIT 许可改造使用。展厅采用 GSAP Flip 的公开接口。随站发布的版权声明见下方目录，案例的许可差异另有记录。 [许可证](public/licenses) · [源码核查](docs/v3-reference.md#下载与许可)

公开查询、发布时间、轻量图源、授权昵称及下载开关共用同一份档案。[公开摄影档案与 CMS 接入](docs/public-catalog.md)

## 摄影档案后台

管理后台独立发布在 `/admin/`。使用 Supabase Auth、PostgreSQL、私有 Storage 和公开档案 Edge Function。首次开通、管理员绑定、批量上传、首页换图、发布和数据恢复见 [后台使用手册](docs/cms-setup.md)。V3.1.1 的代码与资源保存在 `pre-v3.2` 标签。

V3.2 后台的真实服务测试、界面截图及云端验收范围见 [验收记录](docs/cms-verification.md)。

V3.3 把六章首页策展与日常入库分开。操作视频、截图及常用步骤见[可视化策展手册](docs/v3.3/studio.md)，升级前的回退标签为 `pre-v3.3`。

V3.3.1 将策展、页面编辑和日常档案工作分开，使用可隐藏的导航与画布工具。操作说明和浏览器验收见[管理工作台手册](docs/v3.3.1/workspace.md)。

V3.3.5 支持在上传页核对缩略图、调整本批归类、恢复回收站照片，以及直接移动已发布作品。实际浏览器操作、权限验证和 300 张批量导入结果见[照片工作流验收](docs/v3.3.5/verification.md)。
