# 本地调试

- 默认使用 Android Emulator 验证 Android 应用。
- 每次完成项目改动和常规检查后，从仓库根目录运行 `conda run --no-capture-output -n puppletrouble python dev.py`。脚本会启动或复用 FastAPI、打开网页、构建并安装 APK，再在模拟器打开应用。
- 已缓存 Android 依赖时可以追加 `--offline`。要使用另一台已创建的虚拟设备，可以追加 `--avd` 和设备名。
- 收尾时检查后端健康状态及 APK 的实际启动结果，保留网页和模拟器窗口供项目负责人验收。
