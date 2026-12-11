# 信手拈籁

信手拈籁是一款面向音乐初学者的 Android 生活声音创作工具。以校园课程展示为主场景，用户录下一段杯声或桌面敲击，试听并修正分组候选，将片段映射成鼓垫，叠加基础伴奏，保存可重开的工程，并导出 WAV 配乐。工程保留从编排事件到原录音区间的引用，便于回听和替换素材。

## 当前状态

Beta 提供网页和 Android 声音工作台。录音、波形选段、鼓垫演奏、两轨编排与混音、工程版本和 WAV 导出可本地使用。采样键盘、音色库、环境纹理、创作助手和工程包提供页面与操作反馈。

## 项目结构

```text
PuppleTrouble/
├── README.md
├── .gitignore
├── dev.py                       # 打开前后端并构建、安装、启动 Android 模拟器
├── frontend/                    # 网页和 Android 共用的声音工作台与联通检测
├── android/
│   └── app/src/
│       ├── main/kotlin/          # Compose 交互、工程状态、Room、JNI 调用
│       ├── main/cpp/             # 本地 C++／Oboe 音频引擎
│       └── androidTest/         # 真机与 Android 集成测试
├── backend/
│   ├── app/
│   │   ├── main.py              # 页面入口、联调 API 和 SQLite
│   │   ├── api/                 # 后续分析接口预留
│   │   ├── workers/             # 异步任务运行与恢复
│   │   └── modules/
│   │       ├── audio_analysis/  # 声音分析与预训练模型推理
│   │       ├── music_arrangement/ # 音乐编排草案与局部编辑
│   │       └── copywriting/     # 音色名称、素材说明和作品简介
│   └── tests/                   # 算法、接口与任务测试
├── data/                        # 评估素材与可分发基础音色
├── demo/                        # 演示路径与示范工程
└── docs/                        # 需求、设计、计划、测试与参赛材料
    └── 项目计划书/              # 计划书、模板及历史修订资料
```

## 技术栈

| 部分 | 计划选型 |
| --- | --- |
| Android | Kotlin、Jetpack Compose、ViewModel／StateFlow、Room |
| 端侧音频 | C++、Android NDK、JNI、Oboe、Signalsmith Stretch |
| 分析服务 | Python、FastAPI、Pydantic、NumPy、librosa、scikit-learn |
| AI | BEATs 复核敲击相似度，YAMNet 标注环境声，Basic Pitch 转写哼唱，千问负责编排和编辑，DeepSeek 负责文字生成 |

## 开发入口

- [本机启动和 Android 模拟器](docs/环境配置说明.md#5-本地联调windows)
- [文档索引](docs/README.md)
- [开发计划](docs/开发计划.md)
- [技术栈说明](docs/技术栈说明.md)
- [信手拈籁项目计划书 v9](docs/项目计划书/信手拈籁项目计划书v9.docx)
