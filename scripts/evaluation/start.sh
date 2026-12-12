#!/usr/bin/env bash
# The development site and database are local. Never use a linked project.
set -eu
umask 077
repo="$(cd "$(dirname "$0")/../.." && pwd)"
export DOCKER_HOST=unix:///var/run/docker.sock
unset DOCKER_CONTEXT DOCKER_TLS DOCKER_TLS_VERIFY DOCKER_CERT_PATH
while read -r name; do
  case "$name" in
    SUPABASE_*|VITE_*|POSTGRES_*|DATABASE_URL|PGHOST|PGSERVICE|PGPORT|PGUSER|PGPASSWORD) unset "$name" ;;
  esac
done < <(compgen -e)
for bin in node docker supabase; do command -v "$bin" >/dev/null || { echo "请先安装 $bin。"; exit 1; }; done
test -x "$repo/node_modules/.bin/vite" || { echo '请先在仓库根目录运行 npm ci。'; exit 1; }

if test "$#" = 0; then
  if docker container inspect supabase_db_childhood-eval >/dev/null 2>&1 ||
     docker volume inspect supabase_db_childhood-eval >/dev/null 2>&1 ||
     docker volume inspect supabase_storage_childhood-eval >/dev/null 2>&1; then
    echo '本机已有 childhood-eval 实例，未修改。请将原演示目录作为参数继续使用。'
    exit 1
  fi
  demo="$(mktemp -d "${TMPDIR:-/tmp}/childhood-eval.XXXXXXXX")"
  cd "$demo"
  mkdir supabase
  sed 's/^project_id = "childhood-in-light"/project_id = "childhood-eval"/' "$repo/supabase/config.toml" > supabase/config.toml
  cp -R "$repo/supabase/migrations" supabase/
else
  cd "$1"
  test -s test.env || { echo '未找到原演示目录的 test.env。'; exit 1; }
fi
test ! -f supabase/.temp/project-ref || { echo '禁止在已关联项目的目录内启动。'; exit 1; }
grep -qx 'project_id = "childhood-eval"' supabase/config.toml || { echo '仅允许演示项目。'; exit 1; }
printf '演示目录 %s\n' "$PWD"
supabase start -x postgres-meta,imgproxy,edge-runtime > supabase.log 2>&1 || { echo "本地服务启动失败，请查看 $PWD/supabase.log。"; exit 1; }
if test "$#" = 0; then node "$repo/scripts/evaluation/seed.mjs"; fi
printf '请在本机查看 %s/test.env 中的 ADMIN_TEST_EMAIL 和 ADMIN_TEST_PASSWORD。\n' "$PWD"
exec node "$repo/scripts/evaluation/preview.mjs"
