#!/usr/bin/env bash
# publish-math-stand.sh — собрать релиз стенда и выложить на хост math-stand.emd.energy.
#
# Порядок не упрощён ни на шаг: сначала локальная сборка с гейтом ссылок
# (tools/deploy-site.py: ни одна относительная ссылка релиза не должна вести в никуда),
# затем копия в НОВЫЙ stamp-каталог, сверка sha256 нескольких ключевых файлов,
# и только потом атомарное переключение симлинка current. Откат = mv -T на прежний
# release; ничего не перезаписывается на месте, поэтому плохой сборки не бывает.
#
# Использование:
#   bash deploy/publish-math-stand.sh                 # публикация HEAD на хост
#   DEST=root@166.88.225.109 bash deploy/publish-math-stand.sh
#   DRY=1 bash deploy/publish-math-stand.sh           # только сборка и гейт, без выноса
set -u
cd "$(dirname "$0")/.."
: "${DEST:=root@166.88.225.109}"
: "${ROOT_DIR:=/var/www/math-stand}"
: "${STAND:=math-stand.emd.energy}"
PY=${PY:-/usr/local/bin/python}
STAMP=$(date -u +%Y%m%d-%H%M%S)
BUILD=/tmp/math-stand-build/$STAMP

rm -rf "$BUILD"
$PY tools/deploy-site.py --dest "$BUILD/current" || { echo "GATE FAILED · публикация остановлена"; exit 1; }
[[ "${DRY:-}" == "1" ]] && { echo "DRY OK · $BUILD/current"; exit 0; }

PREV=$(ssh -o BatchMode=yes "$DEST" "readlink $ROOT_DIR/current 2>/dev/null || true")
ssh -o BatchMode=yes "$DEST" "mkdir -p $ROOT_DIR/releases/$STAMP"
tar -C "$BUILD/current" -cf - . | ssh -o BatchMode=yes "$DEST" "tar -C $ROOT_DIR/releases/$STAMP -xf -"

# Сверка байтов: что легло на диск — то, что собрано (не «вроде то же самое»).
for f in u3ve-standalone.html index.html assets/synth/problem.js; do
  A=$(sha256sum "$BUILD/current/$f" | cut -c1-16)
  B=$(ssh -o BatchMode=yes "$DEST" "sha256sum $ROOT_DIR/releases/$STAMP/$f" | cut -c1-16)
  [[ "$A" == "$B" ]] || { echo "SHA MISMATCH $f ($A != $B) · current НЕ переключён"; exit 1; }
done

ssh -o BatchMode=yes "$DEST" "ln -sfn $ROOT_DIR/releases/$STAMP $ROOT_DIR/current.tmp && mv -T $ROOT_DIR/current.tmp $ROOT_DIR/current"
CODE=$(curl -s -o /dev/null -m 25 -w "%{http_code}" "https://$STAND/u3ve-standalone.html")
if [[ "$CODE" != "200" ]]; then
  echo "HTTP $CODE · ОТКАТ на ${PREV:-нет предыдущего}"
  [[ -n "$PREV" ]] && ssh -o BatchMode=yes "$DEST" "ln -sfn $PREV $ROOT_DIR/current.tmp && mv -T $ROOT_DIR/current.tmp $ROOT_DIR/current"
  exit 1
fi
echo "PUBLISHED $STAMP · https://$STAND/ · откат: ln -sfn ${PREV:-<prev>} $ROOT_DIR/current.tmp && mv -T $ROOT_DIR/current.tmp $ROOT_DIR/current"
