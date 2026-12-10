# 《童年有光》V3.0 动态验收

[正式网站](https://q2671145117-gif.github.io/Childhood-in-Light/) · [代码 c988bc8](https://github.com/q2671145117-gif/Childhood-in-Light/commit/c988bc8f4e11cfcdce5a5a446ac7dc303c099f01) · [部署](https://github.com/q2671145117-gif/Childhood-in-Light/actions/runs/48553840832)

两段录像从正式站冷启动开始。桌面采用真实滚轮，手机视口采用浏览器原生触摸输入。视频按时序封装为静音 H.264，页面帧率来自单独的性能测量。

| 设备 | 时长 | 独立取帧 |
| --- | ---: | --- |
| [桌面实录](https://raw.githubusercontent.com/q2671145117-gif/Childhood-in-Light/v3.0-review/demo/desktop.mp4) | 33.3 秒 | [画面](demo/desktop-frames.jpg) |
| [手机实录](https://raw.githubusercontent.com/q2671145117-gif/Childhood-in-Light/v3.0-review/demo/mobile.mp4) | 35.1 秒 | [画面](demo/mobile-frames.jpg) |

[桌面开场逐帧](demo/desktop-opening.jpg) · [手机开场逐帧](demo/mobile-opening.jpg)

[正式站 40 张截图](screenshots/README.md) · [原版案例和取舍](research.md) · [浏览器与性能实测](verification.md) · [部署文件核验](qa/pages-files.json)

## 录像时间点

| 动作 | 桌面 | 手机 |
| --- | ---: | ---: |
| 冷启动 | 0.0 秒 | 0.0 秒 |
| 慢速滚动 | 7.6 秒 | 8.1 秒 |
| 快速穿过照片 | 9.7 秒 | 10.9 秒 |
| 反向滚动 | 12.3 秒 | 13.8 秒 |
| 从时光走到成长 | 17.7 秒 | 20.0 秒 |
| 两个摄影展厅 | 18.9 秒 | 21.1 秒 |
| 从展墙展开照片 | 23.1 秒 | 25.2 秒 |
| 全屏中切换照片 | 25.5 秒 | 28.1 秒 |
| 收回并归位 | 26.2 秒 | 28.9 秒 |
| 日期照片 | 28.4 秒 | 30.9 秒 |
| 成长小册 | 30.1 秒 | 32.1 秒 |
| 写给未来 | 31.3 秒 | 33.1 秒 |

[完整时间与视频校验信息](demo/timing.json)

[摄影展厅交互](qa/galleries.md) · [时光相册与成长小册](qa/archives.md)
