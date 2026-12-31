# Camp Curiosity Golf

Mini golf and driving range games for kids and families, based on the real Camp Curiosity course and range at 4425 Landisville Rd, Doylestown, PA.

**Play:** https://golf.campcuriosity.com

This is a static site: plain HTML, CSS, and JavaScript. No build step and no server. Host it on GitHub Pages.

## Modes

- **Mini golf:** 9 top-down holes with pull-back aiming, brick borders, and the lighthouse, wishing well, and blue ramp from the real course.
- **Driving range:** behind-the-golfer view down the field. Touch where you want to aim, hold for power, and let go. Targets are the real 56, 61 and 100 signs, the canoes, barrel and wood board; 10-ball bucket or free practice, Easy / Normal / Hard.

## Editing holes

Hole layouts live in [`js/holes.js`](js/holes.js). Exact hole count, order, and cup positions on the real course are not known yet. Once real hole photos are provided, adjust `js/holes.js` to match.

## Local preview

Open `index.html` in a browser, or serve the folder with any static file server.

## Controller

Xbox and other Bluetooth controllers work through `pad.js`. Mini golf: point the stick to aim, hold A for power, let go. Range: stick aims, LB/RB jump to the next target, hold A and let go. Y mutes, Menu opens the menu.

## Stars and goals

`goals.js` runs the goals page, the "Goal done!" message and the 1 to 3 stars on end screens. The goal list and star scores are in the main `game.js`. Progress is saved in localStorage on each device.
