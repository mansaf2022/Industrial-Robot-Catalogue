# Industrial Robot Catalogue

A static website that helps someone select an industrial robot or cobot from their project requirements.
A questionnaire gives a shortlist with reasons; the full list of robots is a second page.
Plain HTML/CSS/JS, no backend. Built from the code of the Industrial Camera Catalogue.

Brands: FANUC, Universal Robots and Epson (pilot), and ABB, KUKA, Yaskawa, Kawasaki, Nachi, Mitsubishi Electric, DENSO and Stäubli (set 1); Doosan, Techman, JAKA, Dobot, Elite, FAIRINO, Huayan, AUBO, Rainbow, Hanwha, Kassow and NEURA (set 2); Yamaha, Shibaura, Inovance, EFORT, HD Hyundai, Comau, ROKAE, SIASUN, HIWIN, Delta, IAI and Estun (set 3); Panasonic, OTC Daihen, Franka, Flexiv, Neuromeka, Agile Robots, UFACTORY, Standard Bots, Brooks, igus, Codian, autonox and Schneider Electric (set 4).

## Commands (Node 18+, no dependencies; Python 3 for `serve`)
```
npm run build      # validate data/ and write public/data/ and the static pages
npm run coverage   # how often each field is filled in, per brand
npm test
npm run serve      # http://127.0.0.1:8765
```

## Folders
| Path | What |
|---|---|
| `data/` | **Source of truth.** `brands.csv`, `controllers.csv`, `outside-controllers.csv`, `control-links.csv` and one `<brand>.csv` per brand. Files starting with `_` are ignored (`_template.csv`). |
| `schema.json`, `controllers.schema.json`, `outside-controllers.schema.json`, `control-links.schema.json` | Every field, with its rules. |
| `scripts/` | `validate.mjs`, `build.mjs`, `pages.mjs` |
| `public/` | The website. `public/data/`, `public/robot/`, `robots.html` and `controllers.html` are generated: don't hand-edit them. |

## Adding or fixing a robot
1. Open `data/<brand>.csv`. For a new brand, copy `data/_template.csv` and add the brand to `brands.csv`.
2. One row per robot. **Leave a cell empty if the maker doesn't publish the value.** Never estimate.
3. Run `npm run build`. It stops with a message if something is wrong.

### Column rules
- Units are in the column name. Numbers only in the cells. Lists use `|`.
- `id`: starts with the brand id and never changes once published.
- `category`: `articulated` | `scara` | `delta` | `palletiser`. `cobot` is a separate true/false column, because a cobot also has one of these shapes.
- `payload_rated_kg` / `payload_max_kg`: fill in the one the maker publishes. If it gives a single "maximum payload", use `payload_max_kg` only.
- `reach_basis`: how the maker measures reach (`wrist-centre`, `flange`, `arm-length`, `working-diameter`). Use `not-stated` when the document doesn't say.
- `wrist_moment_nm`, `wrist_inertia_kgm2`: one value per wrist axis from J4 outwards (J5, J6). SCARA: J4 only.
- `cycle_s` needs `cycle_test`, the test move and load it was measured with.
- `collab_speed_mms`: cobots only, the maximum speed in collaborative mode.
- `source_url` and `checked` are required. `verify` is `true` when a value is inferred or the maker's documents disagree; say why in `notes`.
- `uses`, `industries`: only what the maker names for the model or its series. Sealing counts as `dispensing`; deburring, grinding, polishing and material removal as `finishing`; milling, drilling and cutting as `machining`.
- `environments`: the maker offers this model, or a version of it, for that environment. Say in `notes` when it is a separate version. `washdown` covers wet use the maker names; an IP rating alone doesn't count.
- `networks`, `options`, `safety_functions`, `safety_standards`: normally in `controllers.csv`, standard or optional. The build adds them to every robot with that controller. Fill them in on the robot only for what is specific to it.
- **An empty cell means "the maker doesn't say", never "no".** If the maker says a robot can't do something, write it in `notes`.

### Controllers
One row per controller in `data/controllers.csv`. `name` must match the robots' `controller` column. A value must hold for every robot with that controller; otherwise put it on the robots it applies to.

### Outside controllers and control links
- `data/outside-controllers.csv`: PLCs, CNCs and motion controllers sold separately from the robots. Compare them on ports, networks and lifecycle status. **No prices.**
- `data/control-links.csv`: one row per published way to use them with a brand's robots. The scope is every robot of the brand that meets all of `controllers`, `families` and `robots` that are filled in.
- `route`: `commands` (a PLC sends the moves, the maker's controller carries them out), `drives` (the outside controller plans the moves) or `built-in` (a PLC inside the robot controller). `maker_controller_stays` says whether the robot maker's controller is still needed; a `drives` link can still need it.
- `excluded_families` is for families the maker rules out, with its words in `excluded_note`. A robot with no link means "none recorded", never "not possible".
- `outside_controllers`: needed unless the PLC is built in. For a `commands` link whose source names only a network, leave it empty and fill in `networks`.
- `robots_not_stated`: `true` when the source names the brand but not its robots. The robot pages then show it as a question for the maker, and it doesn't count as a link.
- Link only what a document states. When it names a PLC brand but no model, say so in `notes`.

## Questionnaire
- `public/js/select/questions.js`: steps, questions, and which industry or task makes a question matter.
- `public/js/select/engine.js`: the selection rules (pure functions, tested in `tests/select.test.mjs`).
- `public/js/ui/select.js`: the pages.
- `public/js/ui/feedback.js`: feedback section under the shortlist. With `feedback_form` set in `settings.json` it opens that Google Form with the result filled in; the message to copy is the fallback. The "answer code" in a message opens the same result: `#/select/result?<code>`.
- Only a published value can remove a robot. A missing value is "ask the maker": it never removes and never counts as met.
- The questionnaire reads these optional robot fields when they exist: `uses`, `environments`, `networks`, `options`, `safety_functions`, `temp_min_c`, `temp_max_c`.

## URLs
`#/select/<step>?<answers>`, `#/select/result?<answers>`, `#/finder?cat=…&b=…&q=…&pay=…&reach=…&s=…`, `#/robot/<id>`, `#/compare?ids=…`

## Publishing
Address: https://mansaf2022.github.io/Industrial-Robot-Catalogue/ (`site.url` in `settings.json`).

`.github/workflows/deploy.yml` builds, tests and publishes `public/` to GitHub Pages on every push to `main`. It does nothing while the repository is private. To publish the first time:
1. Make the repository public (Settings, General, Danger Zone). The code, the data and the whole history become visible.
2. Settings, Pages, Source: "GitHub Actions".
3. Actions, "Publish to GitHub Pages", Run workflow.

Before publishing, `scripts/stamp.mjs` adds a version to every link to our own css, js and font files. GitHub Pages lets browsers keep files for a while, and without the version a returning visitor can get the new page with the old styling. The version is only in the published copy, not in the repository.

`.github/workflows/check.yml` checks pull requests, and `main`. Brand colours in `brands.csv` are provisional.

## Look
Shared with the Industrial Camera Catalogue: graphite header, hero and footer, one slate-blue accent, brand colours only as accents. Font: Hanken Grotesk, served from `public/fonts/` (SIL Open Font License, `OFL.txt`). `public/og-image.png` is the picture shown when someone shares a link.

## Licence
[CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/), see `LICENSE`.
