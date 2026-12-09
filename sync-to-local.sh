#!/usr/bin/env bash
# 把本仓库的插件源码同步到 YesPlayMusic 的插件目录。
#
#   ./sync-to-local.sh                 # 同步到默认目录
#   ./sync-to-local.sh <目标目录>       # 同步到指定目录
#   ./sync-to-local.sh <目标目录> --dry-run   # 只看会改哪些文件，不落盘
#
# 同步完成后需要到 YesPlayMusic 里「设置 → 插件」禁用再启用 multisource 才会生效。
set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEST="${1:-$HOME/AppData/Roaming/YesPlayMusic/plugins/multisource}"
DRY=0
[[ "${2:-}" == "--dry-run" ]] && DRY=1

if [[ ! -d "$DEST" ]]; then
  echo "目标目录不存在：$DEST" >&2
  echo "先在 YesPlayMusic 里装上插件，或手动指定正确的目录。" >&2
  exit 1
fi

# 这些不进插件目录：.git / 打包脚本 / 打包产物 / 临时备份
EXCLUDES=(--exclude='.git' --exclude='dist' --exclude='.gitignore'
          --exclude='package.py' --exclude='sync-to-local.sh'
          --exclude='*.bak' --exclude='node_modules')

changed=()
while IFS= read -r rel; do
  if ! cmp -s "$REPO/$rel" "$DEST/$rel"; then
    changed+=("$rel")
  fi
done < <(cd "$REPO" && tar -cf - "${EXCLUDES[@]}" . | tar -tf - | sed 's|^\./||' | grep -v '^$' | grep -v '/$')

if [[ ${#changed[@]} -eq 0 ]]; then
  echo "已是最新，没有差异文件。"
  exit 0
fi

echo "将更新 ${#changed[@]} 个文件："
printf '  %s\n' "${changed[@]}"

if [[ $DRY -eq 1 ]]; then
  echo ""
  echo "--dry-run，未写入任何文件。"
  exit 0
fi

# 备份被覆盖的旧文件，出问题可以还原
DATA_DIR="$(cd "$(dirname "$DEST")/../plugin-data/multisource" 2>/dev/null && pwd -P)" || DATA_DIR=""
if [[ -n "$DATA_DIR" && -d "$DATA_DIR" ]]; then
  STAMP="$(date +%Y%m%d-%H%M%S)"
  BACKUP="$DATA_DIR/backups/$STAMP"
  mkdir -p "$BACKUP"
  for rel in "${changed[@]}"; do
    mkdir -p "$BACKUP/$(dirname "$rel")"
    cp "$DEST/$rel" "$BACKUP/$rel"
  done
  echo ""
  echo "旧版本已备份到：$BACKUP"
fi

tar -cf - "${EXCLUDES[@]}" -C "$REPO" . | tar -xf - -C "$DEST"
echo "同步完成。"
echo "记得去 YesPlayMusic「设置 → 插件」把 multisource 禁用再启用一次。"
