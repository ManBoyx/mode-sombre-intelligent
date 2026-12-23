[Français](README.md) · **English**

# Smart Dark Mode 2

Darkens light sites by recomputing their colors, and steps back everywhere it has nothing to do.
Everything is computed in the browser: no AI, no data sent.

## Installation
1. `chrome://extensions`: turn on **Developer mode**.
2. **Load unpacked** and choose this folder (or ↻ if it is already there).
3. Reload tabs that are already open.

## When does it act?
These questions are asked in order, stopping at the first "yes":

1. Did you set this site by hand? Your choice is applied.
2. Does another extension handle the theme? It stays in charge.
3. Is the site already dark, or turning dark? Nothing is changed.
4. Otherwise, the page is repainted.

Recognized extensions: Vitrail (`data-vitrail` marker), SpoPlus on Spotify, Enhancer for YouTube when a theme is active,
Dark Reader and Stylus. To add one: `TABLE_VOISINS` in `commun.js`.

## The three engines
The result is checked on screen, and the next engine takes over if the page is still light or takes more than 8 seconds.

| Engine | Method | File |
|---|---|---|
| Main | Reads the site's CSS rules and places a dark copy right after them. Images untouched, menus already dark before they open. | `repeint.js`, `couleurs.js` |
| Backup | Looks at each element and fixes those still light or unreadable. Also assists the main engine. | `secours.js` |
| Emergency | Negative of the page, as in version 1, with hidden menus taken into account. | `urgence.js` |

Also: black logos and text over photos (`images.js`), menus one shade above the page (`menus.js`), work split into 12 ms
slices during loading, then 4 ms (`cadence.js`). These files are only loaded in pages to be repainted.

## Settings
- Icon: Automatic, Always repaint or Leave alone, engine choice, black, dark or anthracite background.
- "Tous mes sites": the list of what you set by hand.
- **Alt+Shift+D**: leave the current site alone, or go back to automatic.

The interface is in French.

## Known limitations
- Content drawn in a canvas (Google Docs, Figma) and light images stay light.
- A site that forces its colors with `!important` on its elements falls back to the emergency engine.
- `chrome://` pages, the extension store and local files are not handled.

## Permissions
`management`: see the list of your extensions. Site access: re-read style sheets hosted on another server.

## Tests
    node test/browser.test.mjs    # real headless Helium, screenshots and measured colors

On real sites: `SHOT_DIR=/folder SHOT_URLS=https://a.com/,https://b.com/ node test/browser.test.mjs`

## License
[MIT](LICENSE).
