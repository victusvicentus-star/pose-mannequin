# Pose Mannequin (ポーズ人形)

A 3D posing mannequin for drawing reference. Runs in the browser (iPhone, Mac, anything) and can be added to the home screen.

- Posable figure with individual finger joints, preset body and hand poses
- Body sliders: age (child to elderly), height, proportions, bust, hips, muscle, fat
- Hair styles, up to 5 figures, image export
- Japanese by default, English toggle

## Develop

    npm install
    npm run build
    python3 -m http.server 8123

Source is in `src/`, the built bundle is `app.js`.
