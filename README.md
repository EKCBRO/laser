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

On a landscape phone, starting a run requests fullscreen if the browser
supports it. Some browsers may keep their address bar visible.

## Share online with GitHub Pages

Publish this folder as a public GitHub repository, then open the repository's
**Settings > Pages**. Under **Build and deployment**, choose **Deploy from a
branch**, select `main` and `/ (root)`, and save. GitHub will display the
public game URL on the Pages settings screen once deployment completes.

## Files

- `index.html` - page and controls
- `style.css` - appearance and responsive layout
- `game.js` - game logic, rendering, and controls
- `stage-text.js` - editable splash-screen titles and messages for feature waves

Open this folder in VS Code, or open the `laser.code-workspace` file in the
parent `arcade` folder. Each game can live in its own folder under `arcade`.

## Context for AI assistants

Copy this prompt when asking an AI assistant to work on the project:

```text
You are helping with Photon Run, a browser-based laser puzzle arcade game.
It is a dependency-free static site: open index.html directly or serve the
folder with `python -m http.server 8000 --bind 127.0.0.1`. There is no build
step, package manager, or test suite.

Project files:
- index.html contains the game page, controls, overlays, instructions, and
  links game.js and style.css.
- style.css contains separate desktop and phone layouts, including the
  landscape phone HUD and touch controls.
- stage-text.js contains editable splash-screen text for feature waves
  1, 3, 7, 11, and 15. Edit its title and message values; use `\n` for line
  breaks.
- game.js contains all game state, procedural wave generation, beam
  simulation, drawing, sound, and keyboard, touch, on-screen, and gamepad
  input. The board is drawn on a 720x540 canvas.

Gameplay: guide one or more colored laser beams through rotatable mirrors
and prisms to hit every matching target in one shot. Walls and color filters
can block beams; prisms split beams, portals route beams across the board,
and moving drones give bonus points. New mechanics appear in later waves:
prisms at wave 3, portals at wave 7, dual red/cyan lasers and filters at
wave 11, and rotatable blasters at wave 15. Players have a timer, limited
retries, and recharging shot energy.

When making changes:
- First inspect the relevant code and preserve existing behavior and the
  no-dependencies/no-build setup.
- Make focused changes and keep game rules, visible instructions, and
  controls in sync when changing gameplay.
- Preserve keyboard, touch/on-screen, and gamepad controls, accessibility,
  and the distinct desktop and phone layouts.
- Use the existing plain HTML, CSS, and JavaScript patterns; do not add a
  framework or tooling unless explicitly requested.
- Verify changes in a browser when practical; there is no automated test
  or build command.
```
