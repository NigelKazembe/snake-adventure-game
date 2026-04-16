# Snake Adventure

Snake Adventure is a browser-based JavaScript game that starts as classic Snake and evolves into a small adventure experience.

You move through procedural levels, collect food and keys, unlock doors, survive enemies, and finish in a boss arena with projectile hazards. The game includes a title screen, pause support, sound effects, background music, and smooth wraparound movement at the map edges.

## Features

- Classic Snake movement and growth
- Wraparound edges so the snake exits one side and reappears on the other
- Procedurally generated levels with different wall layouts and enemy patterns
- Keys and locked doors as simple progression goals
- Smarter enemies that sometimes switch into chase mode
- Final boss level with HP and projectile attacks
- Title screen, pause menu, restart, and mute controls
- Web Audio sound effects and looping background music
- Tutorial section that explains the blocks and core mechanics
- Smooth interpolation-based movement rendering

## Screenshots

These SVG images show the current game style and layout:

![Snake Adventure title and playfield](assets/title-playfield.svg)

![Boss arena with projectiles](assets/boss-arena.svg)

## How to run locally

This project is a static web game, so you do not need a build step.

1. Open the `snake-adventure-game` folder in VS Code.
2. Open `index.html` in your browser, or use a local server.
3. Click **Start Adventure** to begin.

### Optional local server

If you want to serve the game locally, use any static server. For example:

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000` and click into the `snake-adventure-game` folder if needed.

## Controls

- Move: Arrow keys or WASD
- Pause or resume: `P` or `Escape`
- Start: `Start Adventure`
- Restart: `Restart Run`
- Sound: `Mute` / `Unmute`

## Game Rules

- Collect food to increase score and grow the snake.
- Collect all keys before reaching the door.
- Avoid enemies, walls, and boss projectiles.
- In the boss arena, defeat the boss by colliding with its core.
- The snake wraps around the outer edges of the map instead of dying there.

## Deployment

Because this is a static HTML, CSS, and JavaScript game, deployment is simple.

### GitHub Pages

1. Push the project to a GitHub repository.
2. In GitHub, go to **Settings** > **Pages**.
3. Choose the branch you want to publish, usually `main`.
4. Set the folder to `/root`.
5. Save and wait for the Pages URL to appear.

### Netlify

1. Go to Netlify.
2. Drag and drop the `snake-adventure-game` folder, or connect the GitHub repository.
3. Set the publish directory to the project root.
4. Deploy.

### Vercel

1. Import the GitHub repository into Vercel.
2. Choose the project root as the output directory.
3. Deploy as a static site.

### Any static host

Upload the project folder as-is. The entry point is `index.html`.

## Project Structure

- `index.html` - page layout and UI controls
- `style.css` - game shell and tutorial styling
- `game.js` - game loop, procedural generation, boss logic, and audio
- `assets/` - SVG images used in this README

## Notes

- Audio starts after the first user interaction because browsers require it.
- The game is designed to work without external dependencies.
- If you want true screenshot captures instead of SVG mock images, I can generate those too if a browser screenshot tool is available in the workspace.
