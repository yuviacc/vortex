# VORTEX · Fluid Lab — independent deployment

This archive preserves the original files from published version 4, commit
`9229b23c875a856ae3def8fdcc908ce3ad696f07`, project
`appgprj_6b2fb184f5948191a3f4ef58a6a48c9a`.
All original application code and assets are in `dist/`. The original project
README describes the controls, simulations and optional developer tests.

## Local verification

With Node.js and npm installed:

    npm ci
    npm run build
    npm test

No third-party runtime packages, environment variables or API keys are needed.
The build verifies the existing static output without rewriting it.
To run locally, serve the dist directory (for example, with Python 3):

    python -m http.server 8000 --directory dist

Then open http://localhost:8000 in your browser.

## Vercel

1. Extract VORTEX.zip and commit its contents to a new Git repository.
2. In Vercel, import the repository as a new project. Select the root containing
   package.json and vercel.json, and the Other framework preset.
3. Use the included vercel.json settings: npm ci --ignore-scripts for installation,
   npm run build for the build command, and dist for the output directory.
4. Deploy. No environment variables are required.

The shipped WebGL shaders, CPU fallbacks, camera, original UI, pigment transport,
3D smoke, wind tunnel, model import, and capture code remain unchanged. Browser
capabilities and performance depend on the user device. Webcam access requires
a secure origin (HTTPS or localhost) and browser permission.

The additional package.json, package-lock.json, vercel.json, this document and
tools/verify-dist.mjs are deployment-only additions, not edits to the original
project. The original .openai/hosting.json is retained for provenance and is
outside the public Vercel output.
