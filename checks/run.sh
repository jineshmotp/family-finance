#!/bin/sh
# Builds the real site and service, clicks through them on this Mac, then takes the screenshots.
# Each check starts its own household on a free local port and stops it again.
npx vite build --logLevel error && npm run -s service || exit 1
node checks/flows.mjs || failed=1
node checks/shots.mjs "${1:-screenshots}" || failed=1
exit ${failed:-0}
