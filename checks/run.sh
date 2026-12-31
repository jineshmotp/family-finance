#!/bin/sh
# Builds the site, serves the copy on 5236 (this Mac only), runs one check script, then stops the server.
set -e
npx vite build --logLevel warn
npx vite preview --port 5236 --logLevel error & server=$!
trap 'kill $server' EXIT
sleep 1
SITE=http://127.0.0.1:5236/ node checks/flows.mjs || failed=1
SITE=http://127.0.0.1:5236/ node checks/shots.mjs "${1:-screenshots}"
exit ${failed:-0}
