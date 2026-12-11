# 两个摄影展厅的原版移植 · V3.4.1

| 展厅 | 正式入口 | 原版作品段 |
| --- | --- | --- |
| 周老师的镜头 | [打开艺术模式](https://q2671145117-gif.github.io/Childhood-in-Light/teacher/?view=depth) | 12 号完整开场接 10 号完整编排 |
| 小小摄影师 | [打开艺术模式](https://q2671145117-gif.github.io/Childhood-in-Light/young-photographers/?view=depth) | 12 号完整开场接 09 号完整编排 |

## 源文件与版本

| 上游提交 | 直接取用的文件 | 项目内对应文件 |
| --- | --- | --- |
| [12 · Sticky Grid Scroll · 6015d6c](https://github.com/theoplawinski/codrops-sticky-grid-scroll/tree/6015d6c7e66d371618c82b5fb0126d278f88e42d) | `src/index.html`、`src/styles/base.css`、`src/styles/index.css`、`src/scripts/index.js` 中的完整 StickyGridScroll 类 | [开场 HTML、两份原始样式及时间轴](../../../src/pages/gallery-original/sticky) |
| [10 · On-Scroll Layout Formations · 68910ec](https://github.com/codrops/OnScrollLayoutFormations/tree/68910ecf85275bdd7e4d0e47013ba4bf9ec94bde) | `index.html`、`css/base.css`、`js/index.js` 的十组网格与标题动画、`js/smoothscroll.js` 的滚动参数 | [作品段 HTML、样式及时间轴](../../../src/pages/gallery-original/formations) |
| [09 · Staggered 3D Grid Animations · 7c2703d](https://github.com/codrops/Staggered3DGridAnimations/tree/7c2703d41f55005c2758e1031b593d2493d392f8) | `index.html`、`css/base.css`、`js/index.js` 的折转、文字与全幅栅格动画、`js/smoothscroll.js` 的滚动参数 | [作品段 HTML、样式及时间轴](../../../src/pages/gallery-original/stagger) |

三份干净工程先在本地 Chromium 中独立运行，随后进行替图、中文绑定与接入。12 号首图占 100vh，下一段占 425vh，三列四行，容器为正方形并使用原版 cover 取景。10 号有 42 个独立图源、182 个图位。09 号有独立背景图、20 个编号图源、44 个交错图位和结尾的 7×5 栅格。原模板在不同镜头再次使用一个图源时，这里也展示同一件作品。

## 接入差异

- 两个展厅各使用一个同源独立文档，开场和作品段共享滚动位置。12 号按原来的 1440 单位画布换算 rem，后续模板保留 16px 根字号。作品段开头的触发位置相对于该段原点计算。开场等待绑定图片解码，后续段在前一段下方建立布局并按批取图。独立演示初始化时回到页面顶端的操作仅在首次进入生效，追加照片时保留当前阅读位置。原版固定导航只在自己的段落显示。[文档入口与滚动控制](../../../src/pages/gallery-original/frame.ts)
- 原文中的作者品牌和推广链接替换为展厅名、已公开的作品文字和既有浏览入口。原版商业字体采用样式表中的系统回退字体。图片点击或键盘激活后打开现有原幅灯箱。管理员明确指定开场主照片时采用该图，默认采用 12 号原来的第八个图位。
- 展厅读取现有发布目录。每一批照片按上游文件键绑定，未满一批时保留原始空位。作品足够时，后续批次使用新照片接续。网格、列表保持原有检索方式和逐批加载。减少动态偏好、低流量模式另有静态路径。
- 12 号使用 Lenis 1.3.17 的原始 lerp 0.08、滚轮倍率 1.4，10 和 09 号分别使用 Lenis 1.1.9 的 lerp 0.15 和 0.12。三个单独网页组合后，由当前段落接管下一次滚动输入。项目使用官方 GSAP 3.15.1，09 号使用同版本正式 SplitText。10 号两段指定 Expo 的时间轴保留原工程 GSAP 3.12.5 的缓动公式。三个模板的示例图片、远程字体、赞助脚本及试用插件均已从发布包排除。[公开许可证](../../../public/licenses)

[同图逐帧对照、实录与验收结果](verification.md) · [上一版回退点 v3.4.0](https://github.com/q2671145117-gif/Childhood-in-Light/tree/v3.4.0)
