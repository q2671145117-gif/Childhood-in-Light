# 童年有光　｜　独立试展

[下载离线前台 · 2.47 MB](https://github.com/q2671145117-gif/Childhood-in-Light/raw/refs/heads/gpt63-evaluation/docs/evaluation/preview.zip)　·　[本地后台](../../scripts/evaluation/)　·　[复验方法与实测数据](tests.md)　·　[三个原版对照](../exhibitions/evaluation.md)

解压后用新版 Chrome 或 Edge 打开 `index.html`。可以先进入「时光相册」，左右换到「春水上的纸船」，打开照片，再回到原来的拍摄日。进入「成长小册」，从一篇手记翻到那天的相册。最后进入两个展厅，向下滚过开场矩阵，再往回走。

离线版只含合成影像和虚构档案，支持断网浏览。它采用本机哈希地址和内嵌展厅，未接入登录与存储。若本机禁止直接打开 HTML，请按[本地打开说明](../../scripts/offline/)启动回环服务。后台实操另用本地 Supabase，不能用正式账号登录。

## 录屏

点击下表可打开或下载 H.264 MP4。均来自 Chromium 的连续操作，未配音。前台录屏保留了进场、停留、回滚和等待。展厅另有与上游同屏的完整录屏。后台从登录完成后开始，不包含凭据。

| 体验 | 电脑 | 手机触屏或窄屏模拟 | 核对内容 |
| --- | --- | --- | --- |
| 访客浏览 | [1 分 43 秒](https://github.com/q2671145117-gif/Childhood-in-Light/raw/refs/heads/gpt63-evaluation/docs/evaluation/desktop.mp4) | [1 分 36 秒](https://github.com/q2671145117-gif/Childhood-in-Light/raw/refs/heads/gpt63-evaluation/docs/evaluation/mobile.mp4) | 首页正反向、换日、放大、缩略图、日历、手记、搜索、同日换片、返回 |
| 两个展厅 | [1 分 34 秒](https://github.com/q2671145117-gif/Childhood-in-Light/raw/refs/heads/gpt63-evaluation/docs/evaluation/templates.mp4) | [1 分 26 秒](https://github.com/q2671145117-gif/Childhood-in-Light/raw/refs/heads/gpt63-evaluation/docs/evaluation/templates-phone.mp4) | 同一组照片，左边原版，右边移植版 |
| 照片管理 | [42 秒](https://github.com/q2671145117-gif/Childhood-in-Light/raw/refs/heads/gpt63-evaluation/docs/evaluation/admin.mp4) | [37 秒](https://github.com/q2671145117-gif/Childhood-in-Light/raw/refs/heads/gpt63-evaluation/docs/evaluation/admin-phone.mp4) | 预检、移出、上传、授权、移动、查重、回收站、私密恢复 |
| 首页工作室 | [42 秒](https://github.com/q2671145117-gif/Childhood-in-Light/raw/refs/heads/gpt63-evaluation/docs/evaluation/studio.mp4) | 同条录屏含手机取景 | 更换主副图、对照草稿、选两章发布、检查公开内容 |

## 同一组照片，修改前后

以下截图左侧为基线 [8ade29f](https://github.com/q2671145117-gif/Childhood-in-Light/commit/8ade29f350420f7dd3f0a4087d66bec4ec18922a)，右侧为试展。两侧都使用项目自带的合成照片。前台以相同路径和视口加载两次生产构建。后台对照连接同一套隔离样例库。点开可看原尺寸。

### 时光相册

旧封面最大的元素是日期，换日时也难以预知下一幅。现在横幅照片铺开，竖幅保留全高，日期和张数退到画面边缘。桌面可从底片直接换日，手机可在照片上横滑。选中的封面会等图片解码后连同日期与去向一起更新。打开当天的照片再返回，保留的是离开时的拍摄日。

![时光相册左右对照](albums.jpg)

[手机相册](albums-phone.jpg)　·　[电脑单日相册](day.jpg)　·　[手机单日相册](day-phone.jpg)

### 成长小册

旧目录将不同画幅压进同样大小的封面框。现在保留照片的横竖比例，让相邻两本的视线高度错开。手记中的照片只取同日且明确关联了这位出镜者的作品。空栏目收起，未公开小册时提供去相册的入口。

![小册目录左右对照](growth.jpg)

[手机目录](growth-phone.jpg)　·　[电脑个人小册](book.jpg)　·　[手机个人小册](book-phone.jpg)　·　[电脑成长手记](note.jpg)　·　[手机成长手记](note-phone.jpg)

### 照片详情和放大浏览

过去分享链接打开的是单张弹窗。新的独立作品页保留原幅、故事、摄影者、创作者、拍摄日和同组作品。放大后可用键盘或触摸操作，信息栏和缩略图分开显示，下载按钮只在授权时出现。搜索空白页可以从三个拍摄日开始浏览。

![作品详情左右对照](detail.jpg)

[手机详情](detail-phone.jpg)　·　[390 像素信息栏](viewer-phone.jpg)　·　[320 像素缩略图](viewer-small.jpg)　·　[电脑搜索](search.jpg)　·　[手机搜索](search-phone.jpg)

### 后台

上传队列里能直接看大图、删除误选项和设置这一批的活动与日期。手机只展开当前操作需要的区域。工作室里的预览原来总回到序章，修复后可从当前章节继续，进站内页面再回到编辑也保留章节。

![上传左右对照](upload.jpg)

[手机上传](upload-phone.jpg)　·　[电脑选中时光相册后预览](editor.jpg)　·　[手机选中时光相册后预览](editor-phone.jpg)

### 锁定的展厅

保留 Sticky Grid Scroll、On-Scroll Layout Formations 和 Staggered 3D Grid Animations 的原版构图与时间轴。旧版使用样例数据时，开场只填了 2/12 个图位，老师 52/182，孩子 24/79。现在只在渲染时复用当前展厅和筛选范围内的公开照片，作品目录、灯箱与数据库都不新增重复记录。

[修改前后截图](gallery-changes.jpg)　·　[上游源文件与许可](../exhibitions/original/README.md)　·　[78 份同图对照、测量与脚本 ZIP](https://github.com/q2671145117-gif/Childhood-in-Light/raw/refs/heads/gpt63-evaluation/docs/evaluation/templates.zip)

![原版与试展左右对照](templates.jpg)

两个视口共比较 780 次可见图位，最大包围盒差为 0 CSS 像素。老师第 4 组透视网格仍有可见的渲染差异。请结合[逐项数字、图源替换与测试条件](../exhibitions/evaluation.md)查看。

## 试展边界

所有提交只在 `gpt63-evaluation`。未向正式库写入，也没有部署、合并或改动现有相册与配置。实机 Safari、Android 浏览器、托管 Supabase 网关和 Deno 运行时仍待验证。照片量不足时，艺术模式会重复展出同一幅。手机原版开场的小字与窄列按上游保留，可用网格或列表查看。更详细的限制和实测记录见[验收笔记](tests.md)。
