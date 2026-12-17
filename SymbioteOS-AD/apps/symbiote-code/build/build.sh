#!/usr/bin/env bash
# Rebuild the bundled libraries. Run from this build/ folder; writes into ../
set -euo pipefail
npm i monaco-editor@0.58.0 @xterm/xterm@6.0.0 @xterm/addon-fit esbuild
npx esbuild monaco-entry.js --bundle --format=iife --global-name=monaco --minify --loader:.ttf=dataurl --outfile=../monaco.js
npx esbuild worker-entry.js --bundle --format=iife --minify --outfile=../editor.worker.js
npx esbuild xterm-entry.js --bundle --format=iife --global-name=XTerm --minify --outfile=../xterm.js
cp node_modules/@xterm/xterm/css/xterm.css ../
