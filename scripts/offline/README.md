# 断网前台

[下载已打包的测试版](https://github.com/q2671145117-gif/Childhood-in-Light/raw/refs/heads/gpt63-evaluation/docs/evaluation/preview.zip)，解压后打开 `index.html`。浏览器若禁止本地 HTML，可在解压目录启动回环服务。

```sh
python3 -m http.server 43212 --bind 127.0.0.1
```

随后打开 [本机预览](http://127.0.0.1:43212/index.html)。仅使用解压出的离线目录，服务不用联网。文件地址与网址只在本机有效。试用登录、上传和发布请用[本地 Supabase 演示](../evaluation)。

## 重建和检查

在分支根目录运行以下命令。脚本使用 npm 锁定的依赖，测试要求 Chromium，默认路径为 `/usr/bin/chromium`，可以通过 `CHROME_BIN` 指定。

```sh
npm ci
node scripts/offline/build.mjs
node scripts/offline/check.cjs
```

输出位于 `test-results/offline/`。构建脚本校验仓库内 69 份合成图像文件和模拟资料的 SHA-256，内嵌项目字体和许可。使用同一套前台、展厅和页面组件。离线适配集中在构建脚本里，将路径改成哈希路由，将独立展厅改成内嵌子文档，关闭外部网络连接和云端数据入口。没有后台、真实账号或数据库。

检查脚本核对解压前后的 HTML 字节，在离线浏览器中截获文档导航并返回这些字节，后续资源只允许使用内嵌文件。能打开本地文件的电脑还可执行 `node scripts/offline/check.cjs . --file`。当前受管浏览器阻止 `file://` 导航，尚未完成这一步。

要复测回环服务器，请在生成的 `test-results/offline/edition/` 中运行上方 Python 命令，随后在仓库根目录运行 `node scripts/offline/check.cjs . --http`。脚本会核对服务器返回的 HTML 与压缩包内容，只放行固定的本机文档地址，并校验两个展厅筛选前后的网址和选择框。
