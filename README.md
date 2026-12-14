# Tumblewright

A marble contraption puzzle that runs in your web browser.

Marbles drop from brass hoppers at the top of a workshop pegboard, one at a time. You build a contraption out of slants, belts, springs, funnels and more so that a marble lands in the green basket. One marble in solves the puzzle, and you can change the contraption between marbles. The basket, the walls, the grinders and the grey steel parts are fixed; everything in your tray is yours to place.

It's a plain static web site: no server, no build step and no downloads. Everything, the art and the sounds included, is drawn and made by the code itself.

## Play it

- **On your computer:** download or clone this repository and open `index.html` in a browser (Chrome, Edge, Firefox or Safari).
- **Online with GitHub Pages:** in this repository on GitHub, open **Settings → Pages**, set **Source** to *Deploy from a branch*, choose the `main` branch and the `/ (root)` folder, and press **Save**. After a minute or two the game is at `https://<your-user-name>.github.io/LightBluePrint/`.
- **With a local web server** (optional): `npm start`, then go to http://localhost:8080.

Your solved puzzles and best part counts are saved in the browser. Placed parts are not: every puzzle starts on a clear board, including after a page refresh.

## How to play

1. Pick a puzzle. The first three are open; each one you solve opens another.
2. Drag a part from the tray onto an empty square on the board.
3. Press **Drop a marble**. Each press drops one marble, from the hopper with the pulsing ring. Every puzzle has at least 3 marbles.
4. While the next marble waits, move parts around: drag a part to another square, or drag it off the board to put it back in the tray.
5. As soon as one marble lands in the basket, the puzzle is solved. The other marbles are extra tries. If none makes it, press **Try again** to start over.

Solve a puzzle with no more parts than its par to earn three stars. The count is the most parts you had on the board when any marble dropped.

### Controls

| Do this | With the mouse or a finger | With the keyboard |
| --- | --- | --- |
| Put a part on the board | Drag it from the tray to an empty square | |
| Move a part | Drag it to another square | |
| Put a part back in the tray | Drag it off the board (or right-click it) | `Delete` while pointing at it |
| Turn a part on the board | Click or tap it (or the mouse wheel over it) | `R` while pointing at it |
| Turn the next part from the tray | Click or tap it in the tray | |
| Turn a part while dragging it | Mouse wheel | `R` |
| Drop one marble | **Drop a marble** | `Space` |
| Speed up the rolling marble | **Fast ×4** | `F` |
| Clear the board and get all the marbles back | **Start over** | `S` |
| Clear the board | **Clear** (press twice) | `C` (twice) |
| Back to the puzzle list | **Puzzles** | `Esc` |

Parts can't be moved while a marble is rolling. A part dropped on a square that's taken or hatched goes back where it came from.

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
js/game.js        screens, drag and drop, and dropping the marbles
tests/            tests for Node's built-in test runner
```

### Tests

With [Node.js](https://nodejs.org/) 20 or newer:

```
npm test
```

The tests drop every puzzle's marbles one at a time on its stored answer and check that it solves the puzzle, that it uses no more parts than par, that every puzzle has at least 3 marbles, and that no puzzle can be solved with an empty board. They also load the page code into a small stand-in for a browser and play through it.

### Making your own puzzle

Add a block to `js/levels.js`:

```
== My Puzzle
hint: One line of help shown beside the board.
parts: S2 B3 J1
marbles: 3 need 1 par 3
sol: 2,1,S0 3,4,B0 4,4,B0
map:
..H.........
............
(12 rows of 12 squares)
```

- `parts`: part letter and how many. S slant, L low slant, B belt, C crate, F funnel, J spring, O peg.
- `marbles`: marbles per hopper (all the hoppers together need at least 3), how many must reach the basket (1 in every built-in puzzle), and the par.
- `sol`: a known answer as `column,row,letter and facing`, counted from 0 at the top left. Facing 0 is down-right, runs right or straight up; 1 is down-left, runs left or kicks right; 2 is a spring that kicks left.
- Map squares: `.` empty, `:` no building, `#` wall, `H` hopper, `G` basket, `X` grinder. Fixed steel parts: `\` `/` slants, `r` `l` low slants, `>` `<` belts, `C` crate, `V` funnel, `o` peg, `^` `K` `k` springs.

Then run `npm test` to check the answer works.

## About

Tumblewright is an original game in the "drop the balls, build the path" puzzle genre. Its name, art, sounds, parts and puzzles were made for this project; nothing is taken from any other game.
