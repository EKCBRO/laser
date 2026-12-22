# Photon Run

A browser-based laser puzzle arcade game. No dependencies or build step are required.

## Play

Open `index.html` in a browser. To serve the game locally instead, run from
this folder:

```powershell
python -m http.server 8000 --bind 127.0.0.1
```

Open http://localhost:8000 in a browser. On an Android emulator running on
the same computer, use http://10.0.2.2:8000. Stop the server with Ctrl+C.

## Share online with GitHub Pages

Publish this folder as a public GitHub repository, then open the repository's
**Settings > Pages**. Under **Build and deployment**, choose **Deploy from a
branch**, select `main` and `/ (root)`, and save. GitHub will display the
public game URL on the Pages settings screen once deployment completes.

## Files

- `index.html` - page and controls
- `style.css` - appearance and responsive layout
- `game.js` - game logic, rendering, and controls

Open this folder in VS Code, or open the `laser.code-workspace` file in the
parent `arcade` folder. Each game can live in its own folder under `arcade`.
