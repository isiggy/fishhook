# Fishhook

A reaction mechanism editor for phones, in the default template format. Plain HTML, CSS and JavaScript: no build step, no libraries, no server.

## Put it on GitHub Pages

1. Create a public repository, for example `fishhook`.
2. Choose **Add file > Upload files** and drop in everything from this folder, with `index.html` at the top level.
3. Go to **Settings > Pages**. Under **Build and deployment**, choose **Deploy from a branch**, then `main` and `/ (root)`, and save.
4. After a minute or two it is live at `https://YOUR-NAME.github.io/fishhook/`.

On your phone, open that address and choose **Add to Home Screen**. It then runs full screen and offline. On an iPhone this also protects your drawings, because Safari can clear a website's saved data after a week without a visit.

To update the app, upload the changed files. Each device shows the new version the second time it opens the app.

Opening `index.html` straight from disk does not work, because browsers block JavaScript modules there. To try it locally, run `python3 -m http.server` in this folder and open `http://localhost:8000`.

## The template

Every size and colour lives in `js/template.js`, in points.

| Setting | Value |
|---|---|
| Bond length, line width | 14.4, 1.08 |
| Bold width | 1.8 (the wide end of a wedge is 1.5 times this, 2.7, as in ChemDraw) |
| Hash spacing, margin | 2.5, 1.6 |
| Double-bond spacing | 18 % of bond length |
| Atom labels, captions | Arial 10 bold, Arial 10 plain |
| Circled charges | 7.5 pt symbols |
| Reaction arrow | 61.94 long, solid head 10.8 x 2.7 |
| Colours | black, red `#FF0000`, blue `#0080FF`, green `#008000`, navy `#0000A0`, purple `#6F006F`, grey `#7D7D7D` |
| PNG | 600 dpi, with the resolution stored in the file |

The template does not set these, so they are choices: curly-arrow heads are 6.48 x 1.62, cycle-arrow heads 8.6 x 2.3, and cycle step names 8 pt.

When two wide labels sit one bond apart (Pd and Ar, for example), the 1.6 pt margin would hide the bond, so the bond runs closer to the letters.

## Files

| File | What it does |
|---|---|
| `js/template.js` | Template numbers |
| `js/geom.js` | Geometry, and the spline fit that smooths hand-drawn arrows |
| `js/chem.js` | Valences, label reversal, formula subscripts |
| `js/model.js` | The document and edits to it: bonds, rings, clean-up |
| `js/push.js` | Curly arrows: snapping, automatic shapes, the Next step product |
| `js/scene.js` | Places every label, dot, bond, bracket and cycle arrow |
| `js/render.js`, `js/export.js` | SVG, PNG, CDXML and the default template check |
| `js/tools.js`, `js/input.js` | What each tool does with taps, drags and pinches |
| `js/ui.js`, `app.css` | Dock, options strip and sheets |
| `sw.js` | Offline copy. If you add a file, list it here |

## Licences

`fonts/` holds Arimo (same letter widths as Arial, for phones without Arial) and Barlow Semi Condensed, both under the SIL Open Font License; the licence texts are beside them.
