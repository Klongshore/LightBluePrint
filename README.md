# Tumblewright

A marble contraption puzzle that runs in your web browser.

Marbles drop from brass hoppers at the top of a workshop pegboard. Before you let them go, you build a contraption out of slants, belts, springs, funnels and more, so that enough marbles land in the green basket. The basket, the walls, the grinders and the grey steel parts are fixed; everything in your tray is yours to place.

It's a plain static web site: no server, no build step and no downloads. Everything, the art and the sounds included, is drawn and made by the code itself.

## Play it

- **On your computer:** download or clone this repository and open `index.html` in a browser (Chrome, Edge, Firefox or Safari).
- **Online with GitHub Pages:** in this repository on GitHub, open **Settings → Pages**, set **Source** to *Deploy from a branch*, choose the `main` branch and the `/ (root)` folder, and press **Save**. After a minute or two the game is at `https://<your-user-name>.github.io/LightBluePrint/`.
- **With a local web server** (optional): `npm start`, then go to http://localhost:8080.

Your solved puzzles, your best part counts and the last layout on each puzzle are saved in the browser.

## How to play

1. Pick a puzzle. The first three are open; each one you solve opens another.
2. Click a part in the tray, then click an empty square on the board to put it there.
3. Press **Drop marbles**. If enough marbles reach the basket, the puzzle is solved.
4. If not, press **Back to building**, change the contraption, and try again.

Solve a puzzle with no more parts than its par to earn three stars.

### Controls

| Do this | With the mouse | With the keyboard |
| --- | --- | --- |
| Pick a part | Click it in the tray | `1` to `8` |
| Place it | Click an empty square | |
| Turn the part you're about to place | **Turn ↻**, or click the picked part again, or the mouse wheel | `R` |
| Turn a part already on the board | Click it (or the wheel over it) | `R` while pointing at it |
| Take a part off | Right-click it, or pick the eraser and click it | `Delete` while pointing at it, `E` for the eraser |
| Drop the marbles / stop the run | **Drop marbles** | `Space` |
| Run four times as fast | **Fast ×4** | `F` |
| Clear the board | **Clear** (press twice) | `C` (twice) |
| Back to the puzzle list | **Puzzles** | `Esc` |

On a phone or tablet, tap instead of click and use the eraser to take parts off.

### The parts (7)

| Part | What it does |
| --- | --- |
| Slant | A steep plank. Marbles roll down it fast. Faces down-right or down-left. |
| Low slant | A gentle plank. Marbles roll slowly and drop off the low end. |
| Belt | A moving belt that carries marbles along its top, running right or left. |
| Crate | A solid block. Stops marbles and makes a floor. |
| Funnel | Catches marbles anywhere across its square and drops them out of the middle. |
| Spring | Throws a marble back up: straight up, kicking right or kicking left. |
| Peg | A small brass peg that marbles bounce off. |

On the board you'll also meet **hoppers** (where marbles come from), the **basket** (where they need to go), **iron walls**, **grinders** (which break any marble that touches them) and **hatched squares** (where nothing can be built).

### The puzzles (16)

First Tumble · Catch Them · Belt Ride · Bounce House · Detour · Wrong Way · Over the Wall · Two Chutes · Peg Rain · Long Way Round · Uphill · Crossing Paths · Up on the Shelf · Three Spouts · Ping Pong · Grand Contraption

## For tinkerers

```
index.html        the page
css/style.css     the look of the page
js/engine.js      parts, board and marble physics (no browser code; also used by the tests)
js/levels.js      the 16 puzzles as text, each with a known answer
js/art.js         drawing the board, parts and marbles on the canvas
js/audio.js       sound effects, made with the Web Audio API
js/game.js        screens, controls and the run loop
tests/            tests for Node's built-in test runner
```

### Tests

With [Node.js](https://nodejs.org/) 20 or newer:

```
npm test
```

The tests play every puzzle's stored answer and check that it solves the puzzle, that it uses no more parts than par, and that no puzzle can be solved with an empty board. They also load the page code into a small stand-in for a browser and play through it.

### Making your own puzzle

Add a block to `js/levels.js`:

```
== My Puzzle
hint: One line of help shown beside the board.
parts: S2 B3 J1
marbles: 3 need 3 par 3
sol: 2,1,S0 3,4,B0 4,4,B0
map:
..H.........
............
(12 rows of 12 squares)
```

- `parts`: part letter and how many. S slant, L low slant, B belt, C crate, F funnel, J spring, O peg.
- `marbles`: marbles per hopper, how many must reach the basket, and the par.
- `sol`: a known answer as `column,row,letter and facing`, counted from 0 at the top left. Facing 0 is down-right, runs right or straight up; 1 is down-left, runs left or kicks right; 2 is a spring that kicks left.
- Map squares: `.` empty, `:` no building, `#` wall, `H` hopper, `G` basket, `X` grinder. Fixed steel parts: `\` `/` slants, `r` `l` low slants, `>` `<` belts, `C` crate, `V` funnel, `o` peg, `^` `K` `k` springs.

Then run `npm test` to check the answer works.

## About

Tumblewright is an original game in the "drop the balls, build the path" puzzle genre. Its name, art, sounds, parts and puzzles were made for this project; nothing is taken from any other game.
