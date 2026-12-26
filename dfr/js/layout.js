// Where each value goes on the empty form (exported from Numbers), measured 26 Dec 2026.
// Points from the lower left corner of a 1650 x 1275 page.
window.Layout = {
  page: [1650, 1275],
  rows: 13, rowBase: 834.5, rowStep: 30.3,
  // table columns: [left, right]
  cols: {
    detail: [75, 616], on: [616, 739], off: [739, 845], time: [845, 965], pob: [965, 1037],
    cls: [1037, 1128], qty: [1128, 1203], floc: [1203, 1314], sup: [1314, 1420],
  },
  total: { x: [845, 965], y: 441 },
  task: { x: 1155, y: 1136, w: 370 },
  client: { x: 195, y: 1096, w: 362 },
  address: { x: 195, ys: [1066, 1036, 1006], w: 362 },
  head: { x: 1159, w: 362, aircraft: 1095, pilot: 1065, date: 1035, loc: 1005 },
  ring: { Passengers: { x: 987, y: 956, rx: 138, ry: 20 }, Cargo: { x: 1323, y: 956, rx: 112, ry: 20 } },
  pageNumber: { x: 805, y: 45, w: 40, h: 40 }, // the "1" Numbers prints at the foot
};
