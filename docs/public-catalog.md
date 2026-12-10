# 公开摄影档案与 CMS 接入

GitHub Pages 提供公开静态网站。当前正式站使用仓库中的虚构示例档案。接好 CMS 后，站点从一个可匿名读取的 HTTPS JSON 地址读取已公开的照片、相册和成长小册。照片只建一条记录，用拍摄日关联相册，并分别保留摄影者、创作者和出镜人物。

## 发布交接

1. 后台在服务端为照片、媒体及文字检查发布状态与授权。照片必须与相册记录的实际拍摄日一致。任何私密记录、草稿、个人身份及特权媒体地址都应留在受保护的服务端。
2. CMS 发布成功后原子替换公开索引。公开媒体放在可公开访问的位置，私有媒体由后台鉴权后提供。公开导出和保护住的资料应使用不同的访问路径。
3. 在 GitHub 仓库的 **Settings → Secrets and variables → Actions → Variables** 添加 `VITE_PUBLIC_ARCHIVE_URL`，值是公开索引地址；若地址与网站不同源，为 GitHub Pages 源设置公开 CORS。此地址会写入公开站，请使用无需授权令牌的地址。
4. 手动运行一次 **Deploy to GitHub Pages**。之后修改内容仅需从 CMS 发布。前台在首次进入、窗口重新获得焦点及活跃页面每两分钟重新获取索引。后台应提供压缩传输。相册与成长册的查询链接使用固定的 Pages 入口，在发布新拍摄日或新公开册时仍可直接打开。

已有私有后台页面和访问控制仍由后台负责。公开端会再次排除未公开、未到发布时间、未授权显示昵称和档案的项。浏览器接收的网络响应已经对访客可见，因此服务端必须在响应之前完成权限检查。直达 `/photo/?id=` 和成长册深链接只能使用该公开索引。打开下载按钮由 `downloadAllowed` 控制，已公开的图像可以被浏览器保存。

## 公开格式

- 根对象包含 `photos`、`albums`、`children`，可选 `futurePhotoId`。字段见 `src/data/types.ts`。
- 每条公开记录使用 `visibility: "public"` 以及带时区的 ISO 8601 `publishedAt`。修改时可记录 `updatedAt`。`takenAt` 和 `album.date` 使用 `YYYY-MM-DD`。每个拍摄日只导出一个相册，同一天的多个活动用照片的 `activity` 字段分组。补传照片设置它自己的新发布时间，仍关联原拍摄日。
- 成长册只有在 `searchable: true` 时进入公开目录与搜索。照片和文字允许公开后，可使用 `subjectIds`、`creatorId`、`photographerId` 关联已授权昵称。成长条目可单独指定发布时间和可见性。公开稿件中的替代文字、图注和影像本身也需要授权。
- 公开图源使用 HTTPS 或当前站点的根相对路径，提供 `thumbSrc` 和响应式 `srcSet`，使用小型 `ambientSrc`、`focusSrc` 派生图服务三维空间。`originalSrc` 是可公开读取的高清图。长边较大的照片应配低分辨率衍生图以支持低流量模式。
- `activity`、`category`、`theme`/`themes` 用于查找和筛选。`featured`、`home`、`homeRank`、`homePerspective` 和 `galleryCover` 用于策展。相册和成长册可用 `homeStory` 指定首页条目。

用虚构数据本地联调时，给 Vite 传入 `VITE_PUBLIC_ARCHIVE_URL`，然后启动开发服务。前台读取相同的公开格式。不要把完整后台导出置于 `public/` 或部署产物中。
