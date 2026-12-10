# 《童年有光》V1.1 动态验收

[正式展览](https://q2671145117-gif.github.io/Childhood-in-Light/) · [写给未来](https://q2671145117-gif.github.io/Childhood-in-Light/#future) · [本版设计与技术记录](https://github.com/q2671145117-gif/Childhood-in-Light/blob/d94687d47d21736ccd3cab24a2a39bc9a01e7059/docs/v1.1-motion.md) · [部署记录](https://github.com/q2671145117-gif/Childhood-in-Light/actions/runs/48501323982)

## 浏览器演示

两段静音 H.264 视频记录了真实 Chromium 浏览过程。可下载 MP4 到本地播放。

| 视口 | 录像 | 时长 | 画面索引 |
| --- | --- | --- | --- |
| 桌面 1280 × 720 | [下载 MP4（5.3 MB）](https://raw.githubusercontent.com/q2671145117-gif/Childhood-in-Light/v1.1-review/demo/desktop.mp4) | 0:47 | [查看取帧](demo/desktop.jpg) |
| 手机竖屏 390 × 844 | [下载 MP4（2.3 MB）](https://raw.githubusercontent.com/q2671145117-gif/Childhood-in-Light/v1.1-review/demo/mobile.mp4) | 0:50 | [查看取帧](demo/mobile.jpg) |

### 观看位置

| 场景 | 桌面 | 手机 |
| --- | ---: | ---: |
| 放映切换至 2:3 竖幅静物 | 0:01 | 0:01 |
| 原图全屏 | 0:05 | 0:05 |
| 同一天，两种目光 | 0:13 | 0:16 |
| 慢滚，让远处的照片渐渐清晰 | 0:18 | 0:21 |
| 反向恢复前一构图 | 0:20 | 0:23 |
| 共享照片过渡到日期相册 | 0:25 | 0:28 |
| 返回并恢复先前滚动位置 | 0:30 | 0:33 |
| 一起长大 | 0:32 | 0:36 |
| 写给未来 | 0:37 | 0:41 |

录制使用与正式站相同的生产构建。桌面通过 Chromium 滚轮滚动，手机竖屏通过连续触摸拖动。影片按实际经过时间保存为每秒 30 帧，录屏与网页帧率测试分别进行。桌面演示含原生全屏与键盘换片，手机演示含左右滑动换片和展开导航。

[录像校验与尺寸](demo/files.json)

## 验证报告

[正式站逐页截图](screenshots/README.md) · [动态与功能验收](verification.md)

对应网站提交 [d94687d](https://github.com/q2671145117-gif/Childhood-in-Light/commit/d94687d47d21736ccd3cab24a2a39bc9a01e7059)。公开画面来自虚构人物与合成示例。

[动效生命周期与素材检查](audit.md) · [内页与「写给未来」复查](interiors.md)

[桌面滚动过程](desktop-motion.jpg) · [笔记本滚动过程](laptop-motion.jpg) · [手机滚动过程](mobile-motion.jpg)
