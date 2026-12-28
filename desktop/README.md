# 简图 SciPlot 3.0 Windows 便携版

## 第一次打开

1. 完整解压 ZIP。请保留同目录中的 DLL、配置和说明文件。
2. 双击 `SciPlot.exe`。无需安装 Node.js，也无需联网加载前端组件。
3. 点「打开项目」，选取 `examples` 中以 `01_` 开头的文件。单击曲线修改线型与标记，拖动图例移动位置。
4. 拖入自己的数据文件，在预览中核对表头。选择「沿用当前图」更换数据，或从「论文模板」重新选一种样式。操作示例见 `examples/开始使用.md`。
5. 按 `Ctrl + S` 另存包含数据和样式的单图项目。多张图排版时，请在「论文拼图」里单独保存拼图项目。用「导出图表」生成投稿用的图像。

需要回看某一步时，打开工作台的帮助，选择任务可直接进入对应功能。关闭应用后，重新启动时会尝试恢复上一次编辑的单图。保存文件的窗口在本次使用期间会记住上次选定的文件夹。

## 调整网格和图例

在右侧「坐标」点 **主实线 · 副虚线 · 图例阴影**，可以一次恢复主刻度实线、副刻度虚线、白底黑框和右下角黑色阴影。这个操作保留数据、曲线名称、坐标范围和图例位置。若图例原本隐藏，在「细节」中打开「显示图例」。 在「坐标 → 线型与颜色」调虚线段长和间隙，单击图例可改阴影偏移量、颜色与不透明度。

## 如果无法启动

应用适用于 Windows 10/11 x64，需要 .NET Framework 4.8 和 Edge WebView2 Evergreen Runtime。发布包尚未做代码签名。请从可信来源下载，并可用 `Get-FileHash` 对照下载页提供的 SHA-256。

如提示缺少组件，可从微软取得 [WebView2 Evergreen Runtime](https://developer.microsoft.com/en-us/microsoft-edge/webview2/) 和 [.NET Framework 4.8 Runtime](https://dotnet.microsoft.com/en-us/download/dotnet-framework/net48)。还可直接用新版 Edge 或 Chrome 打开同目录的 HTML 独立版。

## 项目与隐私

数据导入、处理、绘图和导出在设备上完成。程序将内嵌页面释放到 `%LOCALAPPDATA%\SciPlot\Desktop-v3\app\index.html`，运行数据存放在同级的 `WebView2` 目录。窗口内的 `https://sciplot.local/index.html` 映射本机文件。桌面版和浏览器版有各自的本地存储。

升级前请先在旧版用「保存项目」另存，再在新版用「打开项目」导入。清除应用数据可能会一并清掉自动保存内容、存档和模板。项目 JSON 和批量导出包包含实际数据，请在分享前检查。

## 从源码构建

仅开发时需要 Node.js 20 或更新版本与 .NET Framework C# 编译器。在仓库根目录执行以下命令。

```powershell
powershell -ExecutionPolicy Bypass -File desktop/build-windows.ps1
```

脚本重建独立 HTML，嵌入可执行文件，生成 `release/SciPlot-Windows-v3/SciPlot.exe` 及同级 ZIP 包。首次构建从 NuGet 下载并校验 `Microsoft.Web.WebView2 1.0.4314.35`，后续可复用缓存。SheetJS 随应用提供。所用组件的许可和通知位于发布包的 `licenses` 目录。
