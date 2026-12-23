# 公开部署指南

日序智排是纯静态 PWA，不需要购买服务器。推荐先用 GitHub Pages 免费公开，再按个人品牌需要绑定域名；如果面向中国内地访问并希望使用阿里云，可选择 OSS 静态网站 + CDN + HTTPS。

## 一、推荐路径：GitHub 仓库 + GitHub Pages

### 1. 创建公开仓库

仓库名建议使用 `rixu-dayflow`，可见性选择 **Public**。本项目已经包含 README、`.gitignore` 和部署工作流，不需要重复初始化文件。

如果本机已经安装 Git：

```bash
git init
git add .
git commit -m "feat: launch Rixu Dayflow v2"
git branch -M main
git remote add origin https://github.com/你的用户名/rixu-dayflow.git
git push -u origin main
```

也可以把 `rixu-dayflow` 文件夹中的内容通过 GitHub 网页上传到仓库。需要保留 `.github/workflows/pages.yml`，它负责自动部署。

### 2. 开启 Pages

1. 进入仓库 `Settings → Pages`。
2. 在 `Build and deployment` 中，将 Source 设为 **GitHub Actions**。
3. 打开 `Actions`，确认 `Deploy to GitHub Pages` 工作流运行成功。
4. 默认地址通常为：

```text
https://你的用户名.github.io/rixu-dayflow/
```

应用入口是该地址下的 `index.html`，产品说明页是 `showcase.html`。部署成功后，将公开地址补到 README 的“在线体验”部分。

### 3. 自定义域名

1. 在仓库根目录新建 `CNAME`，内容只写域名，例如 `plan.example.com`。
2. 在域名 DNS 中添加 CNAME 记录，指向 `你的用户名.github.io`。
3. 回到 `Settings → Pages`，确认 Custom domain 和 DNS 检查。
4. 检查通过后开启 **Enforce HTTPS**。

如果使用根域名而不是子域名，DNS 记录类型按 GitHub 页面提示配置，不要机械套用 CNAME。

官方参考：[GitHub Pages 入门与自定义域名](https://github.blog/developer-skills/github/github-for-beginners-getting-started-with-github-pages/)

## 二、阿里云 OSS + CDN

适合已经使用阿里云、需要自有域名或希望优化特定网络区域访问的情况。

### 1. 创建与上传

1. 创建 OSS Bucket，记录 Bucket 所在地域。
2. 上传本项目全部静态文件，保留目录结构。
3. 在 Bucket 的静态网站设置中，将默认首页设为 `index.html`。
4. 配置公开访问时只开放静态网站所需权限，不要开放写入或列举权限。

### 2. 绑定域名

1. 在 OSS 的域名管理中绑定自定义域名。
2. 按控制台提示到 DNS 添加 CNAME。
3. 如果域名和节点位于中国内地，提前确认实名、ICP 备案等要求，以阿里云控制台实际提示为准。

官方参考：[通过自定义域名访问 OSS](https://help.aliyun.com/zh/oss/user-guide/access-buckets-via-custom-domain-names)

### 3. HTTPS 与 CDN

- 仅小规模展示可配置 OSS 自定义域名证书。
- 面向公开用户建议接 CDN，并在 CDN 侧配置 HTTPS、强制跳转和缓存策略。
- `index.html`、`manifest.webmanifest` 和 `sw.js` 不宜长期强缓存，否则用户可能拿不到新版本；图标与截图可以使用较长缓存。

官方参考：

- [OSS HTTPS 访问与证书配置](https://help.aliyun.com/zh/oss/user-guide/access-oss-by-https-protocol)
- [通过 CDN 与 HTTPS 访问](https://help.aliyun.com/zh/oss/access-by-https)

## 三、手机安装与日历验证

公开地址必须使用 HTTPS，才能完整验证安装与离线能力。

### iPhone

1. 使用 Safari 打开公开地址。
2. 点击底部分享按钮，选择“添加到主屏幕”。
3. 从主屏幕打开，确认独立窗口和离线可用。
4. 打开任意日程块，点击“加入手机日历”，选择系统日历。
5. 确认日历中显示正确时间，并按设置提前提醒。

### Android

1. 使用 Chrome 或支持 PWA 的浏览器打开。
2. 在菜单选择“安装应用”或“添加到主屏幕”。
3. 验证离线打开、单条 ICS 导入与系统日历提醒。

不同浏览器对 Web Share 文件分享的支持不同。不支持时，产品会自动下载 ICS，这是预期回退，不是功能失败。

## 四、上线前检查

- [ ] 仓库为 Public，且不包含个人 JSON 备份或真实日程。
- [ ] GitHub Actions 或 OSS 上的全部文件上传成功。
- [ ] HTTPS 可访问，manifest 和全部图标返回 200。
- [ ] 桌面、iPhone 和 Android 至少各验证一次。
- [ ] 断网后能打开应用外壳并编辑本地数据。
- [ ] ICS 导入后日期、时区、重复和提醒正确。
- [ ] README 已填写真实公开地址。
- [ ] 更新后按需递增 `sw.js` 中的 `CACHE` 版本，并验证旧缓存更新。
- [ ] 展示材料只写已完成能力，不把 ICS 导入描述成实时同步。

## 五、数据与运营边界

当前版本没有账号、服务器数据库、统计埋点或第三方行为分析。公开访问者的数据只存在各自浏览器中。清理浏览器数据、换设备或更换浏览器前，需要手动导出 JSON 备份。

如果后续增加账号和云同步，应同时补充隐私政策、数据删除、备份恢复、安全控制和错误处理，不建议在真实需求验证前直接增加复杂后端。
