# Gym tracker (v1 test build)

Personal Home Screen web app for logging gym sets fast. Plain HTML/CSS/JS, no build step.

- `theme.css` — every color, font and size. Restyle here only.
- `app.css` — layout. `app.js` — the app. `exercises.js` — starter exercises and the ready-made workout days.
- Data is stored on the phone (localStorage). Settings → Export backup saves a JSON file; Import restores it.
- `muscles.js` — how much each exercise trains each muscle, and the weekly targets. `body3d.js` — the 3D body viewer.
- `body.bin` — the body's shapes, built by `tools/build_body.py`. Source: BodyParts3D, © The Database Center for Life Science, licensed under [CC Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/). Changes: simplified, regrouped by muscle, cut to size.
- `devcodes.js` — the menu codes (Settings → Menu codes). Look up a code like `LOG-7` there. When you add a button or panel, give it the next free number; never renumber.
