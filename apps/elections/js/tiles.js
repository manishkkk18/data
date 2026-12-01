// Tile-map layout: one square per unit on a 10 x 8 grid, placed roughly where it sits on the
// map (north at the top). Units split after 1971 are one tile, as everywhere on this page.
// [abbreviation, column, row]
export const TILES = {
  "Jammu & Kashmir and Ladakh": ["JK", 3, 0],
  Punjab: ["PB", 2, 1], "Himachal Pradesh": ["HP", 3, 1], Uttarakhand: ["UK", 4, 1], Sikkim: ["SK", 7, 1], "Arunachal Pradesh": ["AR", 9, 1],
  Chandigarh: ["CH", 2, 2], Haryana: ["HR", 3, 2], "Uttar Pradesh": ["UP", 4, 2], Bihar: ["BR", 5, 2], "West Bengal": ["WB", 6, 2], Assam: ["AS", 8, 2], Nagaland: ["NL", 9, 2],
  Rajasthan: ["RJ", 2, 3], "NCT of Delhi": ["DL", 3, 3], "Madhya Pradesh": ["MP", 4, 3], Jharkhand: ["JH", 5, 3], Meghalaya: ["ML", 8, 3], Manipur: ["MN", 9, 3],
  Gujarat: ["GJ", 1, 4], "Dadra & Nagar Haveli and Daman & Diu": ["DD", 2, 4], Maharashtra: ["MH", 3, 4], Chhattisgarh: ["CG", 4, 4], Odisha: ["OD", 5, 4], Tripura: ["TR", 8, 4], Mizoram: ["MZ", 9, 4],
  Goa: ["GA", 2, 5], Karnataka: ["KA", 3, 5], "Andhra Pradesh & Telangana": ["AP", 4, 5],
  Lakshadweep: ["LD", 1, 6], Kerala: ["KL", 3, 6], "Tamil Nadu": ["TN", 4, 6], Puducherry: ["PY", 5, 6], "Andaman & Nicobar Islands": ["AN", 7, 6],
};
export const COLS = 10;
export const ROWS = 7;
