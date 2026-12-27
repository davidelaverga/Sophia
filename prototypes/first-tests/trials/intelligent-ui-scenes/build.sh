set -e
cd /tmp/oui; rm -rf out; mkdir out
node_modules/.bin/esbuild src/app.tsx --bundle --minify --format=iife --jsx=automatic --define:process.env.NODE_ENV='"production"' --loader:.woff2=file --loader:.jpg=file --alias:katex/dist/katex.min.css=./src/empty.css --loader:.woff=empty --loader:.ttf=empty --asset-names=[name] --outfile=out/app.js --log-level=warning
cp src/index.html out/; ls -la out
