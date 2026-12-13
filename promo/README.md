# Free MusicDock 宣传片（真实 UI 版）

43 秒 · 1920×1080 · 30 fps · 含配乐。成片在 [`out/free-musicdock-promo.mp4`](out/free-musicdock-promo.mp4)。

- 画面全部是真实应用录屏：用隔离的数据目录启动应用，以 3 倍分辨率逐帧录制，再由镜头推拉、甩镜和字幕串起来。没有手绘或仿制的界面。
- 录屏不含系统指针，片中的指针是叠加层，位置取自录制时的真实鼠标轨迹与点击坐标。
- 配乐与音效由代码合成（120 BPM），和画面共用一张节拍表 `tools/timeline.mjs`。
- 可编辑工程在 OpenMotion Studio：「Free MusicDock 宣传片 · 真实 UI 版」（工程 `786884e8-b8d1-44f2-be14-426aea5f2b32`，v7 为导出版）。

## 时间轴

| 时间 | 内容 | 字幕 |
| --- | --- | --- |
| 0–3 s | 开场 5 / 1 / 0 | 大音源 · 个播放器 · 元 · 开源 |
| 3–5 s | 聚合搜索「小美满」 | |
| 5–9.2 s | 酷我 / 酷狗 / QQ / 网易云 / 咪咕逐个切换 | 五大音源 |
| 9.2–14.6 s | 歌单页：点导航、封面载入、下滚一行、点卡片；排行榜 | 歌单 · 排行榜 |
| 14.6–18 s | 双击播放，落到播放条 | 一点就播 |
| 18–24.8 s | 播放详情：封面与逐行歌词 | 歌词同步 |
| 24.8–28.3 s | 均衡器预设切换 | 均衡器 · 混响 |
| 28.3–35.9 s | 15 款主题实时换色 | 15 款主题 |
| 35.9–38.2 s | 封面墙 | |
| 38.2–43 s | 定版：图标、字标、下载地址 | |

## 重新生成

需要 Node 22+、ffmpeg / ffprobe、仓库依赖里的 electron 与 playwright，以及本机的 OpenMotion（提供 HyperFrames CLI）。中间文件默认写到 `$FMD_WORK`（`/tmp/fmd-promo-work`）。

```bash
node promo/tools/record.cjs            # 1. 录屏 → $FMD_WORK/rec/<场景>/frames + meta.json
python3 promo/tools/build_clips.py     # 2. 帧序列 → $FMD_WORK/clips/*.mp4（60 fps）
node promo/tools/music.mjs             # 3. 配乐 → $FMD_WORK/audio/bgm.wav
node promo/tools/speedups.mjs          # 4. 快于 1× 的画面预先压成 1× 片段
# 5. 把片段、配乐和品牌图导入 OpenMotion 工程（openmotion_import_assets），
#    将返回的 asset id 填进 timeline.mjs 的 SRC 与 build.mjs 的 SCORE
node promo/tools/build.mjs --link      # 6. 生成 $FMD_WORK/proj/index.html
bash promo/tools/check/lint.sh         # 7. 静态检查
bash promo/tools/check/check.sh        #    完整检查（运行时、版式、对比度、可读性、音频）
# 8. 本地渲染抽查（promo/tools/check/ 里的 snap.sh、seams.py、vsheet.py、avsync.mjs），
#    通过 OpenMotion 保存 index.html 并导出
```

重剪录屏时，`tools/check/` 里的 `sheet.py`（录屏缩略图）、`fdiff.mjs`（两帧差异）、`vshift.mjs` / `vmatch.mjs`（页面滚动位置）用来对着原帧找切入点；`cmp.mjs` 核对预加速片段的每一帧对应原录屏的哪一刻。

## 两条踩过的坑

- **`data-start` / `data-duration` 必须向下取整。** 四舍五入进位后可能略大于该帧的时间，运行时会算出负的媒体时间，把片段显示成空白（曾出现在换源扫掠的第一帧）。`build.mjs` 里的 `sec()` 已固定为向下取整。
- **快进画面不在渲染时变速。** 需要快于 1× 的片段用 ffmpeg 预先压好（`speedups.mjs`），合成里一律按 1× 播放。

## 发布前需要知道的

- 录屏里是真实的平台内容：歌单封面、歌名、榜单来自酷我、酷狗、QQ 音乐、网易云、咪咕，且会随时间变化。对外发布前请自行确认这些素材的使用授权。
- 桌面歌词窗口没有入片。
- 成片实测：整体响度 −15.7 LUFS，真峰值 −1.0 dBTP；OpenMotion 导出校验通过，1290 帧与本地验证版逐帧一致。
