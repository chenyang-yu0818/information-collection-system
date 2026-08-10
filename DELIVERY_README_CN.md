# Information Collection System 甲方部署说明

## 推荐使用方式

不要把应用安装到每一位顾问电脑上。公司应选择一台长期在线的内部服务器或电脑运行 Docker，所有顾问和客户通过同一个网址访问。

## 首次安装

1. 安装 Docker Desktop，或在 Linux 服务器安装 Docker Engine 与 Docker Compose。
2. 解压交付包并进入项目目录。
3. 将 `.env.example` 复制为 `.env`。
4. 修改 `.env` 中的数据库密码和三个初始员工密码，不要使用示例值。
5. 运行：

```bash
docker compose up -d --build
```

6. 检查：

```bash
docker compose ps
curl http://127.0.0.1:4173/api/health
```

7. 在同一公司网络中打开：

```text
http://服务器局域网IP:4173
```

首次启动会自动载入已配置好的 Section、三个试点 Case Type、材料、Guide 和 Sample，但不会包含演示客户或 Case。

当前初始化模板包含 `CAQ`、`Post-secondary 学签`、`加拿大高中/初中/小学学签`，另有 12 个分类化 Section、236 个字段模板、55 类材料及三套顾问创建问答。客户端本阶段固定显示中文，后台新增和编辑客户可见内容也只填写中文；系统保留稳定字段 Key，方便以后增加自动翻译、表格映射及 AI 检查。

Admin/Manager 可以在 `内容管理 → Case 流程配置` 选择案件类型和规则版本。已发布版本只读；需要修改时先创建下一版草稿，再新增、修改、删除和排序问题，为答案关联客户信息问题与材料，验证后发布。新 Case 使用最新发布版本；已有 Case 保留创建时的问题快照、答案和清单。具体操作见 `docs/workbook-configuration-cn.md`。

交付验收请按 `docs/acceptance-three-case-types.md` 逐项完成，尤其确认学签分支、未成年监护分支、财务材料和客户 Portal 任务均符合顾问实际流程。

Guide 的图片、PDF 和视频样本现在可以直接上传，不再要求先提供外部链接。文件本体与客户上传材料一样保存在持久化上传目录中，完整备份时需要同时备份数据库和上传文件卷。

## 初始员工账户

- `admin@example.com`
- `manager@example.com`
- `emily@example.com`

密码来自公司自己设置的 `.env`。每个初始账户首次登录都必须修改密码。Admin 登录后应创建真实员工账户，并停用不需要的初始账户。

如果本机 Admin 密码遗失，先停止应用，再在项目目录运行：

```bash
ADMIN_NEW_PASSWORD='新的强密码' npm run reset-admin-password
```

命令会先在 `data/backups/` 备份原账号文件，只重置 `admin@example.com`，不会修改客户、Case 或上传文件。完成后重新启动应用。

## 公司内部访问

- 运行 Docker 的电脑必须长期在线，且不能自动休眠。
- 建议由公司 IT 为服务器保留固定局域网 IP，或配置内部域名。
- 不要把 PostgreSQL 的 5432 端口开放到局域网或互联网。
- 正式收集客户身份和移民材料前，应配置 HTTPS。即使是公司内网，普通 HTTP 也不适合长期传输密码和敏感文件。
- 客户 Portal Link 可以通过邮件或微信发送，但链接本身等同于访问凭证，不应转发给无关人员。

## 日常操作

启动：

```bash
docker compose up -d
```

停止：

```bash
docker compose down
```

查看状态：

```bash
docker compose ps
```

查看日志：

```bash
docker compose logs --tail=200 app
```

更新程序：

```bash
docker compose up -d --build
```

不要运行 `docker compose down -v`，其中 `-v` 会删除数据库和上传文件卷。

## 备份

运行：

```bash
./scripts/backup.sh
```

备份目录同时包含 PostgreSQL 数据库转储和上传文件压缩包。备份应加密复制到另一台设备或公司批准的云存储，并定期测试恢复。

Admin 也可以在 System & Backup 下载业务 JSON。JSON 不包含上传文件本体，不能替代完整服务器备份。

## 交付包内容

- Web 应用源码
- Dockerfile 与 Docker Compose
- PostgreSQL 与上传文件持久化配置
- 无客户数据的初始业务模板
- 部署、顾问和验收文档
- 自动化测试
- 新版信息表分类与 CAQ 选材规则说明

交付包不包含开发者本机 `.env`、账号密码、数据库、上传文件或客户资料。

详细业务配置见 `docs/workbook-configuration-cn.md`。
