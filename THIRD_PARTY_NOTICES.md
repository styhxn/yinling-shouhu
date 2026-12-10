# Third-Party Notices

## DH_live / MiniMates

- 上游仓库：https://github.com/kleinlee/DH_live
- 许可证：MIT License（详见上游仓库）
- 本项目集成的内容：`DH_live-main/DH_live-main/web_demo/static/` 下的数字人前端运行时、wasm、加载脚本与示例头像资源。
- 使用说明：
  - 本项目为比赛/学习用途，非商业使用。
  - 示例头像（`assets/`、`assets2/`）版权归上游及相应权利人所有；本项目不主张其所有权。
  - 上游 README 说明：网页部分的商业应用涉及形象授权。商业使用请遵循上游授权说明：https://www.matesx.com/authorized.html
  - 如赛事主办方要求移除示例头像，可将 `assets/`、`assets2/` 替换为已获授权的形象资源，数字人加载逻辑不需要改动。

## 项目自产素材

- `frontend/src/ui/assets/landing/hero.webp`、`dawn.webp`：江南水乡场景图，由本项目使用 AI 图像生成工具原创生成，未使用任何第三方图库素材，可随仓库一起提交与展示。
- `frontend/src/ui/assets/landing/{assistant,safety,health,memory,family}.webp` 与 `docs/作品介绍素材/*.png`：本项目自身界面的截图，版权归本项目。
- 早期使用过的一张带「Qoder AI 生成」角标的示例图已不再引用（长辈端今日页改用 `landing/hero.webp`）。

## 其他依赖

React、Vite、Fastify、Zod、sharp、lucide-react 等依赖分别遵循其各自的开源许可证，详见 `package-lock.json` 与各依赖仓库。
