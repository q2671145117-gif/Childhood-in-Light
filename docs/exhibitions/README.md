# 双摄影展厅 · V3.4.0 历史验收

[本次测试分支的改动和独立对照](evaluation.md)

当前展厅采用原版模板移植。[打开 V3.4.1 的录屏和逐帧对照](original/README.md)

| 展厅 | 正式艺术模式 | Chromium 滚动实录 | 作品区截图 |
| --- | --- | --- | --- |
| 周老师的镜头 | [进入展厅](https://q2671145117-gif.github.io/Childhood-in-Light/teacher/?view=depth) | [观看 MP4](https://raw.githubusercontent.com/q2671145117-gif/Childhood-in-Light/v3.4.0/docs/exhibitions/gallery-teacher.mp4) | [查看截图](gallery-teacher.jpg) |
| 小小摄影师 | [进入展厅](https://q2671145117-gif.github.io/Childhood-in-Light/young-photographers/?view=depth) | [观看 MP4](https://raw.githubusercontent.com/q2671145117-gif/Childhood-in-Light/v3.4.0/docs/exhibitions/gallery-young.mp4) | [查看截图](gallery-young.jpg) |

两段视频从打开页面录到作品区底部。录制环境使用本地生产构建、虚构目录和项目自有的合成示例图。

## 策展

进入后台的「网站编辑 → 页面管理」，选择展厅，即可设置开场主照片、精选顺序、标题、副标题和背景色。「显示开场副标题」可以单独关闭。

每厅最多使用 12 张开场照片。主照片优先，随后按管理员指定的精选顺序取图。精选留空时，系统使用本展厅已标记的精选作品；均无标记时，从本厅公开照片中按拍摄时段取样。只有一张照片时展示单幅。普通作品发布到相应展厅后即可连续浏览。

## 三个原版的运行与改编

- **12 · Sticky Grid Scroll**。原版三列从相反的方向进入，随后左右两列分开、中列上下错开，为标题和副标题留出空间。两个展厅使用这段滚动时间轴，允许跳过，返回时可以反向复现。[原始提交及源码](https://github.com/theoplawinski/codrops-sticky-grid-scroll/tree/6015d6c7e66d371618c82b5fb0126d278f88e42d) · [许可](../../public/licenses/gallery-sticky.txt)
- **10 · On-Scroll Layout Formations**。老师展厅改编第 2、6、7 组的 GSAP 时间轴。开头三组分别由中央向外合拢、由边缘形成组合，以及在两层相反的移动中揭开画面。后续作品按原幅比例组成双幅、主副幅和组照。[原始提交及源码](https://github.com/codrops/OnScrollLayoutFormations/tree/68910ecf85275bdd7e4d0e47013ba4bf9ec94bde) · [许可](../../public/licenses/gallery-formations.txt)
- **09 · Staggered 3D Grid Animations**。孩子展厅采用原版的滚动折转与中心向两翼的错时机制。照片在阅读位置保留原幅，离开时折向远处。每张照片的透视取决于其实际列位置，手机改用两列。原版在 Chromium 中使用当前官方 GSAP 替换历史试用脚本运行。[原始提交及源码](https://github.com/codrops/Staggered3DGridAnimations/tree/7c2703d41f55005c2758e1031b593d2493d392f8) · [许可](../../public/licenses/gallery-stagger.txt)

三个原始项目均已在本地实际运行、滚动并核对。项目沿用官方 GSAP 3.15.1 和 ScrollTrigger，保留三份上游 MIT 声明。演示用图、字体和旧版试用脚本仅用于参考核对。

## 浏览器验收

- 桌面及手机验证开场、前后滚动、跳过、点图放大、关闭、筛选、视图切换和浏览器返回。320 像素宽、手机横屏和系统减少动态设置均可浏览。
- 老师 144 张、孩子 111 张的虚构目录覆盖横幅、竖幅、方幅以及极端宽高比。艺术、网格、列表六种组合均追加到末尾，最终数量和归属与目录一致。
- 另用含一万张虚构作品的目录检查首屏开销。网格初次挂载并请求 30 张图，艺术模式每批 18 张。分别从老师和孩子展厅第 25 幅进入当天相册再后退，恢复了原有 36 幅及原滚动位置。
- 在隔离 Supabase 中修改两个展厅的主照片、精选顺序、副标题和背景色，经发布后在独立匿名浏览器核对，并回退测试发布。

上一版代码保存在 [v3.3.6](https://github.com/q2671145117-gif/Childhood-in-Light/tree/v3.3.6)。
