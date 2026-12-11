#!/usr/bin/env bash
# 银龄守护 · 一键发布与远程运维脚本
# -----------------------------------------------------------------------------
# 把「本地检查 → 打包 → 上传 → 登录 → 部署 → 运维」全套操作集中到一个入口。
# 远程部署/运维本身复用项目已有的 deploy.sh（Node + MySQL + systemd + 自动备份），
# 本脚本不重复造轮子，只负责把改动安全、可回滚地送上线，并提供常用的远程操作。
#
# 前置条件：
#   1. 本机已安装 ssh / scp；建议先跑 `bash ops/release.sh copy-key` 配好免密登录。
#   2. 服务器上已用 deploy.sh 完成过首次部署（/etc/yinling/yinling.env 已存在）。
#   3. 服务器已放行 APP_PORT（默认 3200）与 SSH 端口。
#
# 用法见：bash ops/release.sh --help
set -Eeuo pipefail

SOURCE_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)"

# ---------------------------- 可配置项（可用环境变量覆盖） ----------------------------
DEPLOY_HOST="${DEPLOY_HOST:-118.31.106.211}"   # 服务器 IP / 域名
DEPLOY_USER="${DEPLOY_USER:-root}"             # SSH 用户；非 root 时远程会用 sudo -n
SSH_PORT="${SSH_PORT:-22}"                     # SSH 端口
SSH_KEY="${SSH_KEY:-}"                         # 私钥路径，可留空用默认 ~/.ssh
DEPLOY_PASSWORD="${DEPLOY_PASSWORD:-}"         # 服务器密码：仅从环境/本地 .env.release 读取，绝不写进仓库
APP_PORT="${APP_PORT:-3200}"                   # 应用端口（与服务器已部署的保持一致）
PUBLIC_URL="${PUBLIC_URL:-https://yinling.yuanxusoftware.top}" # 对外访问地址；没配域名可覆盖成 http://IP:端口
REMOTE_TMP="${REMOTE_TMP:-/tmp/yinling-release}" # 服务器上放上传包的临时目录
INSTALL_DIR="${INSTALL_DIR:-/opt/yinling-shouhu}" # 服务器上应用安装目录
PACK_OUT="${PACK_OUT:-$SOURCE_DIR/../releases/yinling-shouhu-src-$(date +%Y%m%d-%H%M).tar.gz}" # 打包产物统一落到工作区 releases/
PACKAGE="${PACKAGE:-}"                         # 已有本地包路径：upload 时设它可跳过重新打包

# SSH_KEY 里的 ~ 在变量中不会自动展开，手动处理
[[ "$SSH_KEY" == "~/"* ]] && SSH_KEY="${HOME}/${SSH_KEY#\~/}"

COMMAND="all"
COMMAND_SET=0
NO_CHECK=0
YES=0
ASK_AI=0
EXEC_ARGS=()

usage() {
  cat <<'EOF'
用法: bash ops/release.sh [命令] [选项]

── 本地操作 ──────────────────────────────────────
  check       本地前置检查：类型检查 + 前端测试（不改任何东西）
  pack        本地打包干净源码（排除依赖/密钥/数据/截图），生成 tar.gz

── 传输与登录 ────────────────────────────────────
  copy-key    把本机 SSH 公钥复制到服务器，配置免密登录（首次用）
  upload      打包并上传到服务器；设 PACKAGE=路径 可上传指定包、跳过打包
  login       SSH 交互登录到服务器（进服务器手动排查时用）

── 部署 ──────────────────────────────────────────
  all         全链路：本地检查 → 打包 → 上传 → 远程部署（默认命令）
  deploy      部署服务器上已上传的最新包（跳过本地检查/打包/上传）

── 远程运维（在服务器上调用 deploy.sh） ──────────
  status      查看服务状态与 /ready 就绪信息
  logs        实时跟踪应用日志（journalctl -f，Ctrl-C 退出）
  restart     重启服务并等待就绪
  stop        停止应用（MySQL 继续运行，数据保留）
  backup      立即备份 MySQL、数据目录与配置
  envcheck    检查服务器环境（系统/内存/磁盘/Node/MySQL/端口），不修改
  ai          交互式配置真实模型（Qwen/DeepSeek/Ark）
  exec <cmd>  在服务器上执行任意命令，如 bash ops/release.sh exec "uptime"

选项:
  --no-check      all/deploy 时跳过本地检查（赶时间用）
  --with-ai       部署完成后提示配置真实模型
  -y, --yes       全程不询问，直接执行
  -h, --help      显示本帮助

可覆盖的环境变量（写在命令前）:
  DEPLOY_HOST=1.2.3.4        服务器地址，默认 118.31.106.211
  DEPLOY_USER=root           SSH 用户，默认 root；非 root 时远程自动加 sudo -n
  SSH_PORT=22                SSH 端口
  SSH_KEY=~/.ssh/id_rsa      指定私钥
  DEPLOY_PASSWORD=***        服务器密码（配了免密就不用）。建议写在本地 .env.release，
                             该文件已被 .gitignore 忽略；绝不要把密码提交进仓库
  APP_PORT=3200              应用端口，默认 3200
  INSTALL_DIR=/opt/yinling-shouhu  服务器应用目录
  REMOTE_TMP=/tmp/yinling-release  服务器临时目录
  PACKAGE=/path/to/x.tar.gz  upload 时指定要传的本地包

典型用法:
  # 首次：先配免密，再一条命令上线
  bash ops/release.sh copy-key
  bash ops/release.sh all

  # 日常更新部署（没有免密时用本地密码文件，不落仓库）
  set -a; . ./.env.release; set +a; bash ops/release.sh all -y

  # 只打包、只上传、只部署（分步）
  bash ops/release.sh pack
  bash ops/release.sh upload
  bash ops/release.sh deploy

  # 登录服务器排查 / 看日志 / 重启
  bash ops/release.sh login
  bash ops/release.sh logs
  bash ops/release.sh restart
EOF
}

log()  { printf '[release] %s\n' "$*"; }
warn() { printf '[release] 警告: %s\n' "$*" >&2; }
die()  { printf '[release] 错误: %s\n' "$*" >&2; exit 1; }

confirm() {
  local prompt="$1"
  (( YES == 1 )) && return 0
  local ans=""
  printf '[release] %s [y/N] ' "$prompt" >&2
  IFS= read -r ans || true
  case "$ans" in
    y|Y|yes|YES) return 0 ;;
    *) die "已取消" ;;
  esac
}

# 安全单引号转义：把任意字符串包成 shell 单引号字面量
sq() { printf "'%s'" "${1//\'/\'\\\'\'}"; }

# 非交互 SSH 公共参数
# 配了 SSH_KEY 或已配免密 → BatchMode=yes（失败就报错，不会卡住等输入）；
# 只给了 DEPLOY_PASSWORD → 走密码认证 + askpass，避免交互式卡死。
ssh_base() {
  local opts=(-o StrictHostKeyChecking=accept-new -o ConnectTimeout=10)
  if [[ -n "$DEPLOY_PASSWORD" && -z "$SSH_KEY" ]]; then
    opts+=(-o BatchMode=no -o PubkeyAuthentication=no -o PreferredAuthentications=password)
  else
    opts+=(-o BatchMode=yes)
  fi
  [[ -n "$SSH_KEY" ]] && opts+=(-i "$SSH_KEY")
  printf '%s\n' "${opts[@]}"
}

# 用临时 askpass 脚本把密码交给 ssh/scp，脚本退出即删除（不落盘到仓库）
setup_askpass() {
  [[ -z "$DEPLOY_PASSWORD" ]] && return 0
  ASKPASS_FILE="$(mktemp "${TMPDIR:-/tmp}/yinling-askpass.XXXXXX")"
  printf '#!/usr/bin/env bash\nprintf "%%s\\n" %s\n' "$(sq "$DEPLOY_PASSWORD")" >"$ASKPASS_FILE"
  chmod 700 "$ASKPASS_FILE"
  export SSH_ASKPASS="$ASKPASS_FILE" SSH_ASKPASS_REQUIRE=force
  export DISPLAY="${DISPLAY:-:0}"
}

cleanup_askpass() {
  [[ -n "${ASKPASS_FILE:-}" ]] && rm -f "$ASKPASS_FILE"
  return 0
}

# 通过 stdin 把整段脚本交给远端 bash 执行，彻底避开 $ / 引号的转发问题。
# 非 root 用户用 sudo -n bash -s（要求免密 sudo）。
remote_run() {
  local script="$1"
  local sopts=()
  mapfile -t sopts < <(ssh_base)
  local target="${DEPLOY_USER}@${DEPLOY_HOST}"
  if [[ "$DEPLOY_USER" == "root" ]]; then
    printf '%s\n' "$script" | ssh "${sopts[@]}" -p "$SSH_PORT" "$target" "bash -s"
  else
    printf '%s\n' "$script" | ssh "${sopts[@]}" -p "$SSH_PORT" "$target" "sudo -n bash -s"
  fi
}

# 交互式 SSH（login / logs / ai / copy-key 需要 TTY，不能用 BatchMode）
ssh_interactive() {
  local cmd="${1:-}"
  local opts=(-o StrictHostKeyChecking=accept-new -o ConnectTimeout=10)
  [[ -n "$SSH_KEY" ]] && opts+=(-i "$SSH_KEY")
  local target="${DEPLOY_USER}@${DEPLOY_HOST}"
  if [[ -n "$cmd" ]]; then
    ssh -t "${opts[@]}" -p "$SSH_PORT" "$target" "$cmd"
  else
    ssh "${opts[@]}" -p "$SSH_PORT" "$target"
  fi
}

# 检查服务器连通性
ensure_reachable() {
  remote_run "echo ok" >/dev/null 2>&1 \
    || die "无法连接 ${DEPLOY_USER}@${DEPLOY_HOST}:${SSH_PORT}；先跑 bash ops/release.sh copy-key，或检查端口与安全组"
}

local_check() {
  (( NO_CHECK == 1 )) && { warn "已跳过本地检查（--no-check）"; return 0; }
  log "本地检查：类型检查 + 前端测试 ..."
  (cd "$SOURCE_DIR" && npm run typecheck) || die "类型检查失败，请先修复"
  # Windows 下 vitest 并发写系统临时目录会 EPERM，固定到项目内目录
  (cd "$SOURCE_DIR" && mkdir -p .tmp-vitest && TMPDIR="$SOURCE_DIR/.tmp-vitest" npm run test -w frontend) \
    || die "前端测试失败，请先修复"
  log "本地检查通过"
}

# 打包：复用已有 deploy.sh pack，把产物路径写入全局变量 PACKAGE
do_pack_local() {
  cd "$SOURCE_DIR" || die "无法进入 $SOURCE_DIR"
  [[ -f ops/deploy.sh ]] || die "未找到 ops/deploy.sh"
  mkdir -p "$(dirname "$PACK_OUT")" || die "无法创建打包输出目录"

  log "打包干净源码（排除 node_modules/.env/数据/截图）..."
  local before after
  before="$(find "$SOURCE_DIR/.." -maxdepth 1 -name 'yinling-shouhu-src-*.tar.gz' -printf '%T@ %p\n' 2>/dev/null | sort -nr | head -1 | cut -d' ' -f2- || true)"

  # Windows/Git-Bash 下 TMPDIR 可能是 C:\...，deploy.sh 的 mktemp+rm 会失败；
  # 强制 POSIX 风格 /tmp，Linux 服务器上无影响。
  if [[ -n "$PACK_OUT" ]]; then
    TMPDIR=/tmp env PACK_OUT="$PACK_OUT" bash ops/deploy.sh pack || die "打包失败"
    PACKAGE="$PACK_OUT"
  else
    TMPDIR=/tmp bash ops/deploy.sh pack || die "打包失败"
    after="$(find "$SOURCE_DIR/.." -maxdepth 1 -name 'yinling-shouhu-src-*.tar.gz' -printf '%T@ %p\n' 2>/dev/null | sort -nr | head -1 | cut -d' ' -f2- || true)"
    PACKAGE="$after"
  fi

  [[ -n "$PACKAGE" && -f "$PACKAGE" ]] || die "未能定位打包产物"
  log "打包完成：$PACKAGE ($(du -h "$PACKAGE" | awk '{print $1}'))"
}

do_upload() {
  # 指定了 PACKAGE 且文件存在则直接用，否则先打包
  if [[ -n "$PACKAGE" && -f "$PACKAGE" ]]; then
    log "使用指定包：$PACKAGE"
  else
    do_pack_local
  fi
  ensure_reachable
  local base
  base="$(basename "$PACKAGE")"
  log "创建服务器临时目录并上传 $base ..."
  remote_run "mkdir -p $(sq "$REMOTE_TMP")" || die "无法创建服务器临时目录"
  local sopts=()
  mapfile -t sopts < <(ssh_base)
  scp "${sopts[@]}" -P "$SSH_PORT" "$PACKAGE" "${DEPLOY_USER}@${DEPLOY_HOST}:${REMOTE_TMP}/${base}" \
    || die "上传失败"
  REMOTE_PACKAGE="${REMOTE_TMP}/${base}"
  log "上传完成：$REMOTE_PACKAGE"
}

do_remote_deploy() {
  ensure_reachable
  if [[ -z "${REMOTE_PACKAGE:-}" ]]; then
    REMOTE_PACKAGE="$(remote_run "ls -t $(sq "$REMOTE_TMP")/yinling-shouhu-src-*.tar.gz 2>/dev/null | head -1" | tr -d '\r' | tail -1)"
  fi
  [[ -n "$REMOTE_PACKAGE" ]] || die "服务器上没有可部署的包，请先执行 upload"

  confirm "即将在 ${DEPLOY_HOST} 上部署（会自动备份数据库与配置），确认继续？"

  local script
  script="$(cat <<EOF
set -e
tmp=$(sq "$REMOTE_TMP")
pkg=$(sq "$REMOTE_PACKAGE")
port=$(sq "$APP_PORT")
stage="\$tmp/stage-\$(date +%s)"
mkdir -p "\$stage"
echo "[remote] 解压到 \$stage"
tar -xzf "\$pkg" -C "\$stage"
# Windows 打包的 .sh 带 CRLF，远程 bash 会报 pipefail\r: invalid option，统一先修掉
find "\$stage" -maxdepth 3 -name '*.sh' -exec sed -i 's/\r\$//' {} + 2>/dev/null || true
cd "\$stage"
echo "[remote] 调用 deploy.sh（含自动备份 + 构建 + 迁移 + 重启）"
APP_PORT="\$port" bash ops/deploy.sh
EOF
)"

  log "远程部署中（这会花几分钟）..."
  remote_run "$script" || die "远程部署失败；用 bash ops/release.sh logs 排查"

  log "核对服务状态："
  remote_run "cd $(sq "$INSTALL_DIR") 2>/dev/null && bash ops/deploy.sh status 2>/dev/null || true" || true

  if (( ASK_AI == 1 )); then
    warn "如需切换真实模型，执行：bash ops/release.sh ai"
  fi
  log "完成。访问地址：${PUBLIC_URL}（备用 http://${DEPLOY_HOST}:${APP_PORT}）"
}

# -------------------------- 各命令实现 --------------------------
cmd_copy_key() {
  local pub=""
  if [[ -n "$SSH_KEY" ]]; then
    pub="${SSH_KEY}.pub"
  else
    # 找本机第一个可用公钥
    for f in "$HOME"/.ssh/id_ed25519.pub "$HOME"/.ssh/id_rsa.pub "$HOME"/.ssh/id_ecdsa.pub; do
      [[ -f "$f" ]] && { pub="$f"; break; }
    done
  fi
  if [[ ! -f "$pub" ]]; then
    warn "未找到 SSH 公钥，先生成一把（一路回车即可）："
    printf '  ssh-keygen -t ed25519 -C "yinling-release"\n'
    die "生成公钥后重跑 bash ops/release.sh copy-key"
  fi
  log "复制公钥 $pub 到 ${DEPLOY_USER}@${DEPLOY_HOST}（按提示输入一次服务器密码）"
  ssh-copy-id -i "$pub" -p "$SSH_PORT" "${DEPLOY_USER}@${DEPLOY_HOST}" \
    || die "复制失败；可手动把 $pub 内容追加到服务器 ~/.ssh/authorized_keys"
  log "免密配置完成，试试：bash ops/release.sh login"
}

cmd_login() {
  log "登录 ${DEPLOY_USER}@${DEPLOY_HOST} ...（退出输入 exit）"
  ssh_interactive ""
}

cmd_remote_simple() {
  local subcmd="$1" label="$2"
  ensure_reachable
  log "$label"
  local script
  script="cd $(sq "$INSTALL_DIR") 2>/dev/null && bash ops/deploy.sh $subcmd"
  remote_run "$script"
}

cmd_logs() {
  ensure_reachable
  log "跟踪应用日志（Ctrl-C 退出）..."
  ssh_interactive "cd $(sq "$INSTALL_DIR") 2>/dev/null && bash ops/deploy.sh logs"
}

cmd_ai() {
  ensure_reachable
  warn "交互式配置模型密钥，请按提示输入；完成后服务会重启"
  ssh_interactive "cd $(sq "$INSTALL_DIR") 2>/dev/null && bash ops/deploy.sh ai"
}

cmd_stop() {
  ensure_reachable
  confirm "确认停止应用服务 ${DEPLOY_HOST}？（MySQL 继续运行，数据保留）"
  cmd_remote_simple "stop" "停止应用服务..."
}

cmd_exec() {
  ensure_reachable
  local cmd="${EXEC_ARGS[*]}"
  [[ -n "$cmd" ]] || die "exec 需要命令参数，例：bash ops/release.sh exec \"uptime\""
  log "在 ${DEPLOY_HOST} 执行：$cmd"
  remote_run "$cmd"
}

# -------------------------- 参数解析 --------------------------
while [[ $# -gt 0 ]]; do
  case "$1" in
    -h|--help|help) usage; exit 0 ;;
    all|pack|upload|deploy|check|copy-key|login|status|logs|restart|stop|backup|envcheck|ai)
      [[ "$COMMAND_SET" -eq 0 ]] || die "只能指定一个命令"
      COMMAND="$1"; COMMAND_SET=1 ;;
    exec)
      [[ "$COMMAND_SET" -eq 0 ]] || die "只能指定一个命令"
      COMMAND="exec"; COMMAND_SET=1
      shift
      EXEC_ARGS=("$@")
      break ;;
    --no-check) NO_CHECK=1 ;;
    --with-ai)  ASK_AI=1 ;;
    -y|--yes)   YES=1 ;;
    *) die "未知参数: $1（用 --help 查看用法）" ;;
  esac
  shift
done

trap cleanup_askpass EXIT
setup_askpass

case "$COMMAND" in
  check)    local_check ;;
  pack)     do_pack_local ;;
  copy-key) cmd_copy_key ;;
  login)    cmd_login ;;
  upload)   do_upload ;;
  deploy)   local_check; do_remote_deploy ;;
  all)      local_check; do_pack_local; do_upload; do_remote_deploy ;;
  status)   cmd_remote_simple "status" "查看服务状态..." ;;
  envcheck) cmd_remote_simple "check" "检查服务器环境..." ;;
  backup)   cmd_remote_simple "backup" "备份数据库与配置..." ;;
  restart)  cmd_remote_simple "restart" "重启服务并等待就绪..." ;;
  stop)     cmd_stop ;;
  logs)     cmd_logs ;;
  ai)       cmd_ai ;;
  exec)     cmd_exec ;;
esac
