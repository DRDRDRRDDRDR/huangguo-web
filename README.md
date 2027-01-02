# 黄果解析站

> 好用的话给 DR 点个 Star；别拿爬虫刷这里的数据，源站不是这么用的。

基于 [jinshengchan/huangguo-fongmi](https://github.com/jinshengchan/huangguo-fongmi) 与 [cluntop/tvbox](https://github.com/cluntop/tvbox)（`js/ss/huangguo.py`、`js/ss/huangguo2.py`）的适配逻辑实现。前端部署在 GitHub Pages，播放解析与反代由 Cloudflare Workers 免费档承担。

## 页面结构

| 页面 | 说明 |
|---|---|
| `index.html` | **首页：全部剧集**（分类 + 排序 + 搜索，滚动自动加载，每批 50 部） |
| `play.html` | **独立播放页**（`?id={ID}&ep={集数}`）：播放器 + 剧集信息 + 选集 + 上一集/下一集 + 相关推荐 |
| `ranks.html` | 排行榜（热播榜 / 推荐榜 / 潜力榜） |
| `topics.html` | 专辑专题 |
| `chigua.html` | 黄果吃瓜 |
| `api.html` | 接口列表（每行可点击直接测试） |

所有列表页统一 **每批 50 条**（`PAGE_SIZE = 50`，`app.js` 第 12 行），滚动到底部自动加载。

## 地址

- 首页：https://drdrdrrddrdr.github.io/huangguo-web/
- 播放页：https://drdrdrrddrdr.github.io/huangguo-web/play.html?id=7460&ep=1
- 线上 Worker：https://hg.drnotdq.top（Cloudflare 脚本名 `huangguo-parser`，账号 `629d7436c0c12e3f9a2ef3e7908f392b`）

## 现在的架构

以下按 `app.js` 与 `worker/index.js` 的实际代码描述（2027-01 现状）：

- **列表、详情、搜索、榜单、话题、吃瓜：浏览器直连源站** `https://huangguoai.io/api/...`（`app.js` 第 9 行的 `SITE`）。源站和 CDN 都返回 `Access-Control-Allow-Origin: *`。直连 4 秒超时或返回非 2xx 时，`api()` 退到 `WORKER + '/raw?url='`，由 Worker 反代同一个 URL 兜底。路径经 `translatePath()` 翻译成源站真实路径，响应经 `shapeResponse()` 归一化成页面期望的 `{list, total, page}` 形状。
- **封面**：浏览器直接取密文，用 WebCrypto 做 AES-CBC 解密（`IMG_KEY` / `IMG_IV`，与 Worker 同值），`MutationObserver` 负责给新插入的卡片解封面。Worker 的 `/media` 只作兜底。
- **播放地址**：唯一必须走 Worker 的一步。源站加密端点拒绝 `Origin: https://drdrdrrddrdr.github.io` 的请求，而浏览器跨域 POST 必然带 Origin，所以 `app.js` 的 `getPlay()` 带 `X-HG-Ts` / `X-HG-Sig` 请求 `WORKER/api/play`。
- **播放流**：优先浏览器直连原始 m3u8（出口是用户真实 IP），直连失败才回退 Worker 的 `/raw` 代理，只回退一次。
- **播放器库**：`play.html` 第 77 行直接写死 `<script src="https://hg.drnotdq.top/hls.js"></script>`。
- **单个 Worker 就够**：Worker 免费档每天 10 万次是按账号算的，多开 Worker 不增加额度。早期版本里的「多 Worker 分流」和 `API_ENDPOINTS` 已经在浏览器直连改造时删掉，现在 `app.js` 只有一个 `WORKER` 常量。

## 接口一览（Worker 侧）

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/` | 服务状态 + 分类与排序枚举 |
| GET | `/api/categories` | 分类、排序、榜单、吃瓜枚举 |
| GET | `/api/all` | 首页聚合 |
| GET | `/api/category/{tid}?page&size&sort` | 分类列表，`tid` = `ai-duanju` / `ai-manju` / `ai-huanlian` / `ai-mogai` |
| GET | `/api/ranks/{type}?page&size` | 排行榜，`type` = `hot` / `recommend` / `potential` |
| GET | `/api/topics` / `/api/topics?slug={slug}` | 话题专辑列表 / 专辑内视频 |
| GET | `/api/chigua?cate&page&size` | 黄果吃瓜，`cate` = `all` / `remen` / `yuanchuang` |
| GET | `/api/search/{关键词}?page&size` | 搜索 |
| GET | `/api/detail/{id}` | 详情 + 剧集列表 |
| GET | `/api/play?url={id或页面地址}&ep={集数}` | 播放解析（含入口轮换） |
| GET | `/media?url` | 封面解密代理 |
| GET | `/raw?url` | HLS 分片与播放列表代理（m3u8 里的 `EXT-X-KEY` URI 会被改写成 `/key?url=`），也用作源站 JSON 的兜底反代 |
| GET | `/key?url` | HLS 密钥代理，只放行 `*.key`；对 `tpN` 候选 host 做运行时探测并按结果缓存顺序（10 分钟），响应经 `caches.default` 按 URL 缓存 1 小时 |
| GET | `/hls.js` | 播放器库代理 |

当前前端只用到 `/api/play`、`/raw`、`/hls.js` 和兜底的 `/media`；其余 `/api/*` 是 Worker 自带的完整接口，供 `api.html` 和外部调试使用。

### `/api/play` 返回字段

```json
{
  "url": "m3u8 原始地址，直连用",
  "proxy": "https://<你的worker>/raw?url=...",
  "preferDirect": true,
  "id": "7460",
  "ep": "1",
  "hevc": "HEVC 备用流地址，可能为空",
  "source": "dx150",
  "declaredDuration": 239.7,
  "workerProbe": { "actualDuration": 239.7, "segments": 42 }
}
```

- `url` 取加密接口返回的 `streams.main`，为空时取 `streams.preview`；`proxy` 是对应的 `/raw` 代理地址；`preferDirect` 恒为 `true`，播放页据此优先直连。
- `workerProbe` 是 **Cloudflare 出口**的观测值，只用于诊断，**不能**用来判定用户能否完整播放。
- 旧流程兜底时字段是 `url` / `proxy` / `preferDirect` / `id` / `ep` / `title` / `source`（`api` 或 `page`）/ `declaredDuration` / `workerProbe`，拿不到流地址时 `url` 为空字符串。

## 数据源与协议要点

### 源站

- 主用 `https://huangguoai.io`。`huangguoai.com` 自 2026-11-11 起不可达（DNS 被污染到 Facebook 网段，直连与 DoH 均超时）。
- 仓库里的 `worker/index.js` 与线上 `huangguo-parser` 是同一份脚本：第 3 行 `SITE` 是 `https://huangguoai.io`，并定义了 `SITE_FALLBACKS = ['https://huangguoai.io','https://huangguoai.com']`（主域失败时轮换）。
- 封面 CDN 从 `pic.wirqed.cn` 换成了 `pic.drleao.cn`，AES-CBC 解密逻辑不变。

### 接口加密：dx150-edge-v1

站点 2026-11-09 起把业务接口迁到加密通道，旧的 `/api/videos/{id}/play` 返回的 `video_url` 恒为空，这正是「解析不了」的直接原因。协议如下：

1. 握手 `POST /api/playback/request`，body 为 `{v:1, type:'hello', client_pub:<base64url ECDH P-256 公钥>}`
2. 服务端返回 `server_pub`、`salt`、`kid`、`sid`、`server_time`、`expires_at`
3. ECDH 协商出共享密钥，经 HKDF-SHA256 按 `dx150-edge-v1\n<scope>\n<site>\n<kid>\n<sid>\n<req|res>` 派生双向 AES-GCM 密钥
4. 业务请求封装为 `{method, path, body:<base64>, content_type, visitor_id}`，加密后包成 `{v:1, type:'call', kid, sid, seq, ts, ciphertext}` 发出，响应同样加密返回内层 HTTP 结果

**播放地址的正确取法**：`POST /api/videos/{id}/episodes/{ep}/playback`，解密后得到 `data.streams.main`，实测第 1 集 240 秒 / 42 分片，带 `via_m=dx150` 签名。

### 封面是加密二进制

封面响应为 AES-CBC 加密的**原始二进制**（不是 base64 文本），密钥 `f5d965df75336270`、IV `97b60394abc2fbe1`。Worker 按二进制解密后校验 JPEG/PNG/WebP/GIF 魔数再返回；浏览器端 `app.js` 用同样的密钥和 IV 解密成 dataURL。

### CDN 按「请求出口 IP」下发不同播放列表

这是本项目最重要的一条实测结论，**不要把它当成源站 bug 或本站解析错误**：

| 请求出口 | m3u8 时长 | 分片数 | 说明 |
|---|---:|---:|---|
| **住宅 / 移动 IP（用户浏览器）** | **240s** | **42** | 完整片源 |
| Cloudflare Worker（数据中心 IP） | 54s | 7 | 预览片段 |

同一个 `video_url`、同一份签名，仅因**出口 IP 不同**，CDN 返回不同播放列表。因此播放页优先浏览器直连原始 m3u8，`/raw` 只在直连失败时兜底。

### 跨域可用性（实测）

m3u8、密钥（`crypt.key`）、ts 分片**全部返回 `Access-Control-Allow-Origin: *`**，因此浏览器可跨域直连，无需代理。抽查结果：

```
m3u8      status=200  ACAO=*  240s / 42 片 / EXT-X-ENDLIST
crypt.key status=200  ACAO=*  len=16
#0  ts    status=200  ACAO=*  3,546,816 B
#21 ts    status=200  ACAO=*  3,435,328 B
#41 ts    status=200  ACAO=*     52,080 B
```

## 自建部署指南

### 线上实例参考

| 项 | 值 |
|---|---|
| Worker 脚本名 | `huangguo-parser`（`wrangler.toml` 的 `name`） |
| Cloudflare 账号 ID | `629d7436c0c12e3f9a2ef3e7908f392b` |
| 对外域名 | `hg.drnotdq.top`（自定义域名） |
| workers.dev 子域 | 账号级关闭（查脚本 subdomain 状态是 `enabled: false`） |
| 绑定的 Secret / 环境变量 / 其他绑定 | 无（Cloudflare API 查 `huangguo-parser` 的 secrets 列表为空、settings 的 `bindings` 为空） |
| 线上脚本最近更新时间 | 2027-01-02T12:32:05Z，`last_deployed_from: api` |

**仓库与线上同源**：`worker/index.js` 与线上 `huangguo-parser` 是同一份脚本（2027-01-02 同步），含整套反爬层（UA / Origin / 签名 / proof，见下文）与 `huangguoai.io` 站点常量；脚本**不读任何环境变量**（`grep 'env\.'` 0 命中），所有可调项都是顶部常量。原 `/dbg` 调试路由已删除，非 `/api` 的未知路径返回 404。从仓库 `npx wrangler deploy` 出来的 Worker 与线上行为一致，前提是先把 `HG_ALLOW_ORIGINS` 换成你自己的 Origin。

### 1. 前置条件

- 一个 Cloudflare 账号（Worker 免费档即可）。
- Node.js 18 以上，`npx wrangler` 可用（等价于全局装 `wrangler`）。
- 一个 GitHub 仓库（建议 fork 本仓库），Pages 来源设为 GitHub Actions。
- 可选：一个你自己控制的域名或子域，用来给 Worker 挂自定义域名。

### 2. 部署 Worker

在仓库根目录：

```bash
npx wrangler login
npx wrangler deploy
```

`wrangler.toml` 只有 4 行：

```toml
name = "huangguo-parser"
main = "worker/index.js"
compatibility_date = "2026-10-01"
workers_dev = true
```

`name` 决定 Cloudflare 上的脚本名；想换名字就改这里。`workers_dev = true` 只有在账号开启 workers.dev 子域时才会给 `*.workers.dev` 地址，线上账号这个开关是关的，所以对外用的是自定义域名。

**部署前必改**：`worker/index.js` 第 3 行的 `SITE` 已经是 `https://huangguoai.io`（源站现址）。自建时必须把第 463 行的 `HG_ALLOW_ORIGINS` 换成你自己的页面 Origin，否则业务接口一律 403 `reason=origin`。

### 3. Worker 的配置项

口径先说清：仓库这份 `worker/index.js` 不读任何环境变量，所有可调项都是脚本顶部常量；线上那一份同样不读 env（secrets 和 bindings 都为空），只是把值写死在顶部常量里。想用 wrangler 的环境变量或 Secret 管理，需要自己把常量改成 `env.HG_XXX`，并在 `wrangler.toml` 的 `[vars]` 或 `npx wrangler secret put` 里绑定同名变量。

| 名称 | 线上值 / 示例 | 含义与注意 |
|---|---|---|
| `SITE` | `https://huangguoai.io` | 源站 origin。Worker 的抓取、`Referer`、`abs()` 都基于它。 |
| `SITE_FALLBACKS` | `['https://huangguoai.io','https://huangguoai.com']` | 主域失败时的备选域名。 |
| `HG_SIG_SECRET` | 与 `app.js` 第 60 行同值（本来就在前端公开） | 时间窗口 HMAC 的密钥。签名内容 `${win}\n${pathname}${search}`，`win = floor(unix秒 / 300)`；请求头 `X-HG-Ts = win*300`、`X-HG-Sig = hex(HMAC-SHA256)`；时间窗口前后各容忍 1 个 300 秒窗口。改这个值必须同步改 `app.js`。它是防不执行 JS 的脚本门的公开密钥，不是机密。 |
| `HG_ALLOW_ORIGINS` | `['https://drdrdrrddrdr.github.io']` | 站点 Origin 白名单。元素必须是 `scheme://host`，**不带路径、不带尾斜杠**。请求带了 `Origin` 时必须与某一项完全相等；没带 `Origin` 时要求 `Referer` 以某一项开头。它要写你**实际访问页面的 Origin**：官方 Pages 的 Origin 是 `https://drdrdrrddrdr.github.io`（host 是 `drdrdrrddrdr`）。写成 `https://drdrddrrddrdr.github.io`（少一个 d）或带上 `/huangguo-web/` 路径，都会让所有业务请求 403 `reason=origin`。 |
| `HG_FREELOAD_UA` | `/HGhub\|HPP-dev\|Dart\//i` | UA 命中就 403 `reason=ua`，用来封已知的蹭接口客户端。 |
| `HG_PROOF_SECRET` | 脚本内有，值不写进文档 | 无感 proof 票据的 HMAC 密钥，跟 `HG_SIG_SECRET` 不是同一个。不要公开值。 |
| `PROOF_TTL` | `1800`（秒） | proof 有效期 30 分钟。 |
| `IMG_KEY` / `IMG_IV` | `f5d965df75336270` / `97b60394abc2fbe1` | 封面 AES-CBC 的密钥与 IV，必须与 `app.js` 的 `IMG_KEY` / `IMG_IV` 同值。 |
| `DX_ESCAPE_CF` | `['https://d2f1636icqru0f.cloudfront.net','https://d2prlw64zv3q3a.cloudfront.net']` | 取 escape-config 的两个 CloudFront 入口。 |

### 4. 挂自定义域名

Cloudflare Dashboard → Workers & Pages → `huangguo-parser` → Settings → Domains & Routes → Add Custom Domain，填你自己的域名，等证书签发。线上 `hg.drnotdq.top` 就是这么挂的。账号的 workers.dev 子域是关着的，这一步不做就没有可用入口。

### 5. 部署前端

1. 改三处硬编码的 Worker 地址，只改 `app.js` 不够：
   - `app.js` 第 11 行 `const WORKER = 'https://hg.drnotdq.top';`
   - `play.html` 第 77 行 `<script src="https://hg.drnotdq.top/hls.js"></script>`
   - `api.html` 第 66 行 `const WK = "https://hg.drnotdq.top";`（接口列表页的测试链接）
2. 如果你的页面 Origin 不是 `https://drdrdrrddrdr.github.io`（例如 fork 后是 `https://<你的用户名>.github.io`），把 Worker 的 `HG_ALLOW_ORIGINS` 换成你的 Origin。
3. 改了 `app.js`、`play.html` 或 `style.css` / `play.css` 就 bump 缓存版本号：
   - `app.js?v=20270102a` 出现在全部 6 个页面（`index.html`、`play.html`、`ranks.html`、`topics.html`、`chigua.html`、`api.html`）
   - `style.css?v=20261113b` 出现在全部 6 个页面；`play.css?v=20261113b` 只在 `play.html`
   - 规则：改哪个文件就 bump 哪个 `?v=`，同一类文件在所有页面用同一个新值；格式沿用「日期 + 小写字母」，现在是 `20270102a`。GitHub Pages 的 CDN 和浏览器都会缓存旧文件，不 bump 会出现「改了代码线上没生效」，或者旧 `app.js` 不带签名导致 `/api/play` 403 `sig:missing`。
4. 推送 `main`。`.github/workflows/pages.yml` 在 `push` 到 `main` 和 `workflow_dispatch` 时运行：`actions/checkout@v4` → `actions/configure-pages@v5` → `actions/upload-pages-artifact@v3`（`path: .`，整仓库根目录原样发布）→ `actions/deploy-pages@v4`；权限 `contents: read`、`pages: write`、`id-token: write`；并发组 `pages`，`cancel-in-progress: true`。
5. 仓库 Settings → Pages → Build and deployment → Source 选 `GitHub Actions`，否则 workflow 会在 deploy 步骤失败。
6. 这个 workflow 只发布前端，**不部署 Worker**；Worker 要按第 2 步单独 `npx wrangler deploy`。

### 6. 部署后验证

- `curl https://<你的worker>/api/` 返回 200 和分类枚举（这是免防护路径，curl 也能过）。
- 浏览器打开站点进播放页，DevTools → Network 里 `/api/play?...` 是 200，响应 `source` 为 `dx150`，`url` 带 `via=dx150`。
- 若你的 Worker 带反爬层：直接拿 curl 打 `/api/play` 会得到 403 `{"error":"forbidden","reason":"ua"}`，这是预期行为，不是部署失败；用浏览器 UA、但带错 Origin 打业务接口，应得到 403 `{"error":"forbidden","reason":"origin"}`，说明 `HG_ALLOW_ORIGINS` 生效了。仓库版 `worker/index.js` 与线上同一份，同样有这两道检查。

## 403 原因与反爬层（线上 Worker）

请求进入 `handle()` 后，对「业务接口」按下面的顺序检查，命中即返回 403：

1. `looksLikeBrowser` → `reason=ua`
2. `isFreeloaderUA` → `reason=ua`
3. `isAllowedOrigin` → `reason=origin`
4. `verifySig` → `reason=sig:missing` / `sig:expired` / `sig:bad`
5. 可选 proof：带了 `X-HG-Proof` 才校验，失败 `reason=proof:malformed` / `proof:expired` / `proof:bad`；不带就放行

| reason | 触发条件 | 怎么修 |
|---|---|---|
| `ua` | UA 为空；或命中脚本特征 `curl/`、`wget/`、`python-requests`、`python-urllib`、`aiohttp`、`httpx`、`scrapy`、`go-http-client`、`java/`、`okhttp`、`axios/`、`node-fetch`、`undici`、`libwww`、`httpclient`、`postmanruntime`、`insomnia`、`apache-httpclient`；或含 `headlesschrome`、`phantomjs`、`selenium`、`puppeteer`、`playwright`；或 `Referer`、`Origin`、`Sec-Fetch-Site`/`Sec-Fetch-Mode` 一个都没有；或命中 `HG_FREELOAD_UA` | 用真实浏览器访问；自己写客户端时带上浏览器 UA 与 Origin/Referer |
| `origin` | 带了 `Origin` 但不在 `HG_ALLOW_ORIGINS` 里；没带 `Origin` 时 `Referer` 也不以白名单项开头 | 核对 `HG_ALLOW_ORIGINS` 是否等于站点 Origin（少一个字母、多一个路径都会挂）；在地址栏直接打开接口 URL（没有 Origin/Referer）也会命中这条 |
| `sig:missing` | 没有 `X-HG-Ts` 或 `X-HG-Sig` | 前端用的是旧缓存 `app.js`，bump `?v=` 重新发布；自写客户端要复刻签名 |
| `sig:expired` | `X-HG-Ts` 所在窗口与当前窗口差超过 1 | 校准本机时钟 |
| `sig:bad` | 密钥不一致，或签名用的 `path+query` 与实际请求不完全一致 | 核对 `HG_SIG_SECRET` 与 `app.js` 同值；签名串里的 query 要和实际请求逐字一致 |
| `proof:malformed` / `proof:expired` / `proof:bad` | 带了 `X-HG-Proof` 但格式不对 / 过期 / 验签失败 | 不带 proof 就不校验；`app.js` 目前不发 proof，出现这类原因说明有别的客户端带了脏头 |

响应体固定是 `{"error":"forbidden","reason":"<原因>"}`，HTTP 403，CORS 头仍然带（`Access-Control-Allow-Origin: *`，`Access-Control-Allow-Headers: X-HG-Ts,X-HG-Sig,Content-Type`）。`OPTIONS` 预检直接放行。

**免防护路径**：`/api/` 与 `/api/categories`（探活与枚举，不校验 UA/Origin/签名）；`/api/challenge` 只查 UA 指纹；`/hls.js`、`/media`、`/raw` 和所有非 `/api` 路径不设防（`<img>`、`<video>` 直接发起的请求不带自定义头）。

**无感人机验证**：`POST /api/challenge` 收 `{signals:{dwell,moves,jitter,spread,cores,tz}}` 打分，满分 100、阈值 70，达标签发 proof（格式 `窗口号.HMAC`，有效期 30 分钟，指纹取 UA + Accept-Language 的哈希，刻意不绑 IP，避免移动网络换 IP 误杀）。线上脚本里这套仍在，但**不带 proof 的请求宽容放行**，带了才强制校验，避免发布瞬间把缓存旧页面的用户整体拒掉；仓库的 `app.js` 自 39149a1 起不再采集信号、也不再调用 `/api/challenge`，所以这一层目前是休眠的。

**Cache API 缓存（线上 Worker）**：读接口命中缓存直接返回，不打源站。`/api/`、`/api/categories` 1 小时，分类 5 分钟，排行榜 10 分钟，话题、吃瓜 15 分钟，详情 10 分钟，搜索 3 分钟；`/api/play` 因签名有时效不缓存。

## 播放握手 403 与入口轮换

源站的 Cloudflare WAF 按出口 IP 封 `/api/playback/*`：Cloudflare Worker 的数据中心出口请求 `huangguoai.io` 的握手直接返回 403 封禁页（同一出口访问 `/api/videos/{id}` 详情是正常的）。自建 Worker 看到的现象就是「健康检查正常、详情正常、一播放就握手 403」。

`playViaDx` 按下面的顺序轮换入口，某个入口握手或调用失败（HTTP 非 200、抛异常、解密后的响应里没有流地址）就换下一个：

1. `dxLastBase`（上次成功的入口，内存里记着，后续播放优先复用）
2. `SITE`（线上是 `https://huangguoai.io`）
3. `https://huangguoai.com`
4. `escape-config` 公布的 `fallback_main_origin`
5. `escape-config` 的 `fallback_wildcard_suffixes` 里每个后缀，拼随机子域 `https://<6位随机标签>.<后缀>`（首字符字母，后 5 位字母数字）

`escape-config` 由源站放在两个 CloudFront 入口，每 5 分钟一个 slot 发布：

- `https://d2f1636icqru0f.cloudfront.net/escape-config/<slot>.json`
- `https://d2prlw64zv3q3a.cloudfront.net/escape-config/<slot>.json`

`slot = floor(Date.now() / 300000)`，字段 `fallback_main_origin`（字符串）和 `fallback_wildcard_suffixes`（对象，取各键下数组元素的 `suffix` 去重）。Worker 侧缓存 10 分钟；两个入口都取不到时沿用上一次缓存。全部入口都失败时，`/api/play` 退回旧流程（先 `/api/videos/{id}/play?ep=N`，再不行读页面 `videoInitialData`），这段输出 `source` 是 `api` 或 `page`，`url` 可能为空。

## 常见问题排查

**选集显示 0 集。** `app.js` 的 `shapeResponse()` 详情分支以前只调 `fromItem()`，把源站 `data.episodes` 丢了，播放页 `DATA.episodes` 就是空数组；9aadd51 起改用 `fromDetail()`，返回 `episodes`（每项 `{ep, title, duration}`）和 `vod_*` 字段。还出现 0 集就依次查：浏览器拿到的 `app.js` 是不是新版（看 `app.js?v=`，以及文件里有没有 `fromDetail`）；`/api/videos/{id}` 返回的 `data.episodes` 是否真的为空或字段改了名；`vod_episode_count` 有没有值。

**播放页提示「播放地址解析失败，请换一集重试」。** `getPlay()` 在 `/api/play` 非 2xx 时抛 `play HTTP <状态>`。看 DevTools 里该请求的状态码和响应 `reason`，按上面那张表定位；403 基本都是 `ua` / `origin` / `sig:*`。

**提示「无播放地址」。** `/api/play` 返回 200 但 `url` 为空：`playViaDx` 所有入口都没拿到 `streams.main` / `streams.preview`，旧流程也没拿到 `video_url`。先确认 Worker 的 `SITE` 是活着的域名（部署第 2 步），再看 `escape-config` 能不能取到；源站协议变更时也会这样。

**只能播 54 秒、7 个分片。** 播放流走了 Worker 代理，出口是数据中心 IP。播放页本来优先直连原始 m3u8，只有直连失败才回退 `/raw`；看 DevTools 里视频请求是不是 `.../raw?url=`，是的话说明直连失败被回退了。

**封面裂图。** 浏览器端解密要求封面 CDN 返回 `Access-Control-Allow-Origin: *` 且 `IMG_KEY`/`IMG_IV` 与源站一致；不满足时封面解不出来（显示占位图）。可以用 Worker 的 `/media` 对比兜底。

**改了 `app.js` 线上没生效，或用户仍报 403 `sig:missing`。** 没 bump `?v=`，浏览器或 Pages CDN 还在发旧文件，见部署第 5 步第 3 条。

**自己部署的 Worker `/api/detail` 返回空。** 先确认 `SITE` 是活着的域名（现在是 `https://huangguoai.io`）；被改回 `https://huangguoai.com`（2026-11-11 起不可达）就会全空。

## 本地预览

```bash
python -m http.server 8080
```

本地页面从源站取数并请求 Worker；本地 Origin `http://localhost:8080` 不在线上 Worker 的 `HG_ALLOW_ORIGINS` 里，`/api/play` 会 403 `reason=origin`。要本地验证播放，得换成自己的 Worker 并把 `http://localhost:8080` 加进 `HG_ALLOW_ORIGINS`。

## 请自行部署（不要共用我的接口）

本仓库在线站点只是演示。Worker 的解析接口**仅授权本人站点使用**，请不要把你的 App / 站点指向我的 Worker。

自己用请务必：

1. 自己注册一个 Cloudflare 账号；
2. 把 `worker/index.js` + `wrangler.toml` 部署成你自己的 Worker（`npx wrangler deploy`；`SITE` 已是 `https://huangguoai.io`，记得把 `HG_ALLOW_ORIGINS` 换成你的 Origin）；
3. 给这个 Worker 挂你自己的自定义域名（Workers & Pages → 你的 Worker → Settings → Domains & Routes → Add Custom Domain）；
4. 把 `app.js` 第 11 行的 `WORKER`、`play.html` 第 77 行的 hls.js 地址、`api.html` 第 66 行的 `WK` 改成你自己的域名，再部署前端；
5. 如果 Worker 用了 `HG_ALLOW_ORIGINS` 白名单，把你的站点 Origin 写进去。

直接白嫖我接口的客户端会被限速，并且它请求的每一张图片都会被替换成下面这张提示图：

![请支持项目](please-support.png)

## ⭐ 支持项目

如果这个项目帮到你，请给仓库点个 Star：**https://github.com/DRDRDRRDDRDR/huangguo-web**

站点内容来自第三方公开站点，使用者需自行遵守当地法律法规与版权规则。
