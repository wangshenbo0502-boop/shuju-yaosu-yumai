# 渝脉
重庆文旅消费需求预测与旅游资源智能配置决策舱，CQ-v7.0。供赛事评审与非商业演示。

## 运行已构建的系统
安装 Git、Git LFS 和 Node.js 22 或更高版本。仓库可公开克隆，宣传片保存在 Git LFS，请使用下方命令下载完整资源。项目包含四个篇章、24 个三维机位、228 处公示景区和原版分析交互。

~~~sh
git lfs install
git clone https://github.com/wangshenbo0502-boop/shuju-yaosu-yumai.git
cd shuju-yaosu-yumai
git lfs pull
node frontend/scripts/serve.mjs --check
node frontend/scripts/serve.mjs
~~~

在 Chrome 或 Edge 中打开 http://127.0.0.1:4173/#home 。Windows 也可双击根目录的“启动渝脉决策舱.cmd”。启用硬件加速和 WebGL 2。大模型首次载入需要时间。Ctrl+C 关闭本机服务。常规演示不需要 npm 安装、地图密钥或登录其他服务。

选择“山城名录”里的洪崖洞，点击“查看客流”。在“读懂重庆”切换首见与修订值，在“预见重庆”回放 12 月 18 日留出，在“服务重庆”比较四组巡查与跨区调配。Alt+1 至 Alt+4 切换篇章。Home 返回全景，H 查看三维操作。场景采用艺术化比例，不用于量距。接待、观览、线上关注、轨道客运分别计量。历史结果不代表实时运营状态。

## 开发与服务
前端源码在 frontend/src，预构建入口在 frontend/dist。为避免重复，服务从 frontend/public 提供完整的三维、视频、地形和分析资源。若需重建，在 frontend 中依次运行 npm ci 和 npm run build，再运行 npm run verify。分析数据版本及校验值见 frontend/public/analysis-data/manifest.json。

渝知助手须由部署者独立配置。在线问答读取 YUMAI_API_KEY 或本机受保护配置，语音依赖 YUMAI_QWEN_ROOT 指向的外部语音环境。仓库不含密钥和外部语音模型。使用在线助手会向 frontend/scripts/ai/transport.mjs 中配置的第三方服务发送问题及所选上下文，请先核准服务和发送范围，不要输入个人身份、票据或保密信息。助手输出须人工核验，不能直接用于开放、交通或调度决定。

## 数据和素材
来源包括重庆文旅公示平台、重庆市文化和旅游发展委员会名录、万盛经开区统计月报及年鉴。各页面的数据档案列明统计期和单位。保留模型与素材的[原始署名和许可](frontend/public/cq53/credits.md)。三维网格含 Lionel 的 Dazu Rock Carvings 改编，部分仅供非商业用途。未经许可请勿公开传播或转用宣传片、素材或赛事数据。仓库不包含身份证明、业务票据或账号密钥。
