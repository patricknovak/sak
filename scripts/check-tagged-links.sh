#!/usr/bin/env bash
# Tagged links keep their tags (15 December 2026). Every sibling brand and every host ask links to Super Pools with
# utm_* tags, and the landing page counts a visit only from the tags on the address it ends up on (landing/site.js,
# landing_hit and funnel_hit). If a hop on the way (www to the bare domain, page.html to the clean address) drops the
# query string, every visit is counted as untagged and the campaign review reads zero. This follows each link the way
# a browser would and fails when the address it lands on has lost utm_campaign.
set -u
fail=0
while read -r url; do
  [ -z "$url" ] && continue
  out=$(curl -sS -L -o /dev/null --max-time 20 -A 'superpools-linkcheck' -w '%{http_code} %{num_redirects} %{url_effective}' "$url" 2>&1)
  code=${out%% *}; rest=${out#* }; hops=${rest%% *}; final=${rest#* }
  if [ "$code" = "200" ] && printf '%s' "$final" | grep -q 'utm_campaign=sp_check'; then
    echo "kept  $hops hop(s)  $url -> $final"
  else
    echo "LOST  $code $hops hop(s)  $url -> $final"; fail=1
  fi
done <<'LIST'
https://superpoolsai.com/?utm_source=check&utm_campaign=sp_check
https://superpoolsai.com/nfl-playoff-pools?utm_source=check&utm_campaign=sp_check
https://superpoolsai.com/nfl-playoff-pools.html?utm_source=check&utm_campaign=sp_check
https://www.superpoolsai.com/?utm_source=check&utm_campaign=sp_check
https://www.superpoolsai.com/nfl-playoff-pools.html?utm_source=check&utm_campaign=sp_check
https://superpoolsai.com/host.html?utm_source=check&utm_campaign=sp_check
LIST
exit $fail
