/* Camp Curiosity mini golf hole layouts.
 *
 * These holes are plausible short lanes that match the real course footprint
 * (about 19 m by 10-11 m, long axis NW-SE, blue turf, brick borders). Exact
 * hole count, order, and cup positions are not known yet. Edit this file once
 * real hole photos are available.
 *
 * Coordinates are in hole units. Each hole is drawn to fit the play area.
 * shape.type is "poly" (points) or "circle" (cx, cy, r).
 */
window.CAMP_HOLES = [
  {
    id: 1,
    name: "Tee Lane",
    par: 2,
    blurb: "A straight opener, just like the long blue lanes.",
    tee: { x: 180, y: 520 },
    cup: { x: 180, y: 78 },
    shape: { type: "poly", points: [[118, 40], [242, 40], [242, 560], [118, 560]] },
    obstacles: []
  },
  {
    id: 2,
    name: "Mulch Path",
    par: 2,
    blurb: "Stay on the blue. The cup sits a little off center.",
    tee: { x: 150, y: 530 },
    cup: { x: 214, y: 86 },
    shape: { type: "poly", points: [[100, 48], [260, 48], [260, 568], [100, 568]] },
    obstacles: [
      { type: "block", x: 168, y: 300, w: 54, h: 22 }
    ]
  },
  {
    id: 3,
    name: "Lighthouse",
    par: 3,
    blurb: "Putt around the white lighthouse and its little garden.",
    tee: { x: 180, y: 540 },
    cup: { x: 180, y: 72 },
    shape: { type: "poly", points: [[96, 36], [264, 36], [264, 580], [96, 580]] },
    obstacles: [
      { type: "lighthouse", x: 180, y: 300, r: 28 }
    ]
  },
  {
    id: 4,
    name: "Brick Bend",
    par: 3,
    blurb: "A dogleg along the brick. Bank it if you like.",
    tee: { x: 120, y: 530 },
    cup: { x: 250, y: 90 },
    shape: {
      type: "poly",
      points: [
        [70, 568], [170, 568], [170, 200], [300, 200],
        [300, 48], [200, 48], [200, 150], [70, 150]
      ]
    },
    obstacles: []
  },
  {
    id: 5,
    name: "Blue Ramp",
    par: 3,
    blurb: "The raised platform with the blue slope. Ride it up.",
    tee: { x: 180, y: 545 },
    cup: { x: 180, y: 70 },
    shape: { type: "poly", points: [[92, 34], [268, 34], [268, 586], [92, 586]] },
    obstacles: [
      { type: "ramp", x: 118, y: 250, w: 124, h: 78, boost: 1.18 }
    ]
  },
  {
    id: 6,
    name: "Side Lane",
    par: 2,
    blurb: "One of the narrower lanes along the side of the course.",
    tee: { x: 180, y: 520 },
    cup: { x: 180, y: 90 },
    shape: { type: "poly", points: [[132, 52], [228, 52], [228, 556], [132, 556]] },
    obstacles: []
  },
  {
    id: 7,
    name: "Wishing Well",
    par: 3,
    blurb: "The red wishing well with the brown roof. Curve around it.",
    tee: { x: 180, y: 540 },
    cup: { x: 180, y: 74 },
    shape: { type: "poly", points: [[94, 38], [266, 38], [266, 578], [94, 578]] },
    obstacles: [
      { type: "well", x: 180, y: 292, r: 32 }
    ]
  },
  {
    id: 8,
    name: "Woods Dogleg",
    par: 3,
    blurb: "Turn toward the trees, then find the cup.",
    tee: { x: 245, y: 530 },
    cup: { x: 110, y: 88 },
    shape: {
      type: "poly",
      points: [
        [190, 568], [300, 568], [300, 150], [160, 150],
        [160, 48], [60, 48], [60, 200], [190, 200]
      ]
    },
    obstacles: [
      { type: "flag", x: 246, y: 250 }
    ]
  },
  {
    id: 9,
    name: "Round Green",
    par: 2,
    blurb: "The separate circular green at the southeast end.",
    tee: { x: 180, y: 292 },
    cup: { x: 180, y: 118 },
    shape: { type: "circle", cx: 180, cy: 200, r: 132 },
    obstacles: [
      { type: "block", x: 180, y: 200, w: 36, h: 16 }
    ]
  }
];
