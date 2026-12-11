// Artisan's closet MSRP, part number -> USD, from Artisan_Closet_Price_List_4.xlsx (Part prices
// tab), sent by Artisan on December 10, 2026, with the shoe racks (SO SR..) repriced by Artisan
// afterwards. A closet's price is the sum of its parts (see
// catalog.js), as on the list's "Closets with parts" tab.

export const PRICES_ARE_SAMPLE = false;

export const PRICE_LIST = {
  // Side panels
  "SO SP1590": 224.40,
  "SO SP2490": 348.94,
  // Top, bottom and toe kick kits, 15" deep
  "SO TB1515": 58.54,
  "SO TB1815": 70.27,
  "SO TB2115": 81.98,
  "SO TB2415": 93.86,
  "SO TB2715": 105.59,
  "SO TB3015": 117.30,
  "SO TB3315": 129.02,
  "SO TB3615": 140.75,
  // Top, bottom and toe kick kits, 23.75" deep
  "SO TB1524": 86.75,
  "SO TB1824": 104.67,
  "SO TB2124": 122.61,
  "SO TB2424": 140.77,
  "SO TB2724": 158.70,
  "SO TB3024": 176.63,
  "SO TB3324": 194.57,
  "SO TB3624": 212.50,
  // Top, bottom and toe kick kits, corner
  "SO CTB3015": 214.02,
  "SO CTB3615": 305.77,
  "SO CTB4224": 418.42,
  // Back panels
  "SO BP1590": 100.18,
  "SO BP1890": 122.24,
  "SO BP2190": 144.32,
  "SO BP2490": 166.67,
  "SO BP2790": 188.75,
  "SO BP3090": 210.82,
  "SO BP3390": 232.88,
  "SO BP3690": 254.95,
  // Back panels, corner
  "SO CBP3015": 421.63,
  "SO CBP3615": 509.91,
  "SO CBP4224": 598.75,
  // Shelves, 15" deep
  "SO S15": 26.58,
  "SO S18": 32.44,
  "SO S21": 38.31,
  "SO S24": 44.26,
  "SO S27": 50.14,
  "SO S30": 56.00,
  "SO S33": 61.88,
  "SO S36": 67.75,
  // Shelves, 23.75" deep
  "SO S15D": 42.87,
  "SO S18D": 52.34,
  "SO S21D": 61.81,
  "SO S24D": 71.40,
  "SO S27D": 80.87,
  "SO S30D": 90.34,
  "SO S33D": 99.81,
  "SO S36D": 109.29,
  // Shelves, corner
  "SO S30ER": 89.73,
  "SO S36ER": 131.30,
  "SO S42ER": 181.10,
  // Hanging rods
  "Z HR24": 36.21,
  "Z HR27": 38.15,
  "Z HR ER3015": 39.09,
  "Z HR30": 39.30,
  "Z HR33": 42.77,
  "Z HR ER3615": 43.87,
  "Z HR36": 44.31,
  "Z HR ER4224": 94.58,
  // Shoe racks
  "SO SR15": 101.44,
  "SO SR18": 123.88,
  "SO SR21": 146.31,
  "SO SR24": 161.31,
  "SO SR27": 182.70,
  "SO SR30": 204.10,
  "SO SR33": 225.50,
  "SO SR36": 246.89,
  // Slab Oak full doors
  "SO PC1590-FD": 275.96,
  "SO PC1890-FD": 296.35,
  "SO PC2190-FD": 336.31,
  "SO PC2490-FD": 366.88,
  "SO PC2790-FD": 521.73,
  "SO PC3390-FD": 572.31,
  "SO ER4290-FD": 705.52,
  // Slab Oak upper doors
  "SO PC1555.5": 96.88,
  "SO PC1855.5": 116.40,
  "SO PC2155.5": 135.93,
  "SO PC2455.5-2D": 154.69,
  "SO PC2755.5": 174.22,
  "SO PC3055.5": 193.75,
  "SO PC3355.5": 213.28,
  "SO PC3655.5": 232.81,
  // Glass full doors
  "GD PC1590-FD": 542.05,
  "GD PC1890-FD": 637.12,
  "GD PC2190-FD": 732.20,
  "GD PC2490-FD": 828.53,
  "GD PC2790-FD": 989.02,
  "GD PC3390-FD": 1179.17,
  // Glass upper doors
  "GD PC1555.5": 354.76,
  "GD PC1855.5": 416.43,
  "GD PC2155.5": 478.08,
  "GD PC2455.5": 586.21,
  "GD PC2755.5": 647.87,
  "GD PC3055.5": 709.53,
  "GD PC3355.5": 771.19,
  "GD PC3655.5": 832.84,
  // Drawer boxes for 15" deep closets
  "B 15H DRAWER": 85.92,
  "B 15N DRAWER": 46.23,
  "B 18H DRAWER": 94.01,
  "B 18N DRAWER": 54.79,
  "B 21H DRAWER": 105.18,
  "B 21N DRAWER": 61.49,
  "B 24H DRAWER": 113.66,
  "B 24N DRAWER": 69.74,
  "B 27H DRAWER": 123.67,
  "B 27N DRAWER": 75.13,
  "B 30H DRAWER": 132.15,
  "B 30N DRAWER": 82.06,
  "B 33H DRAWER": 137.16,
  "B 33N DRAWER": 83.61,
  "B 36H DRAWER": 144.49,
  "B 36N DRAWER": 99.41,
  // Drawer boxes for 23.75" deep closets
  "B 15M/B DRAWER": 66.98,
  "B 15T DRAWER": 35.42,
  "B 18M/B DRAWER": 73.87,
  "B 18T DRAWER": 39.91,
  "B 21M/B DRAWER": 80.71,
  "B 21T DRAWER": 43.96,
  "B 24M/B DRAWER": 88.00,
  "B 24T DRAWER": 48.50,
  "B 27M/B DRAWER": 95.26,
  "B 27T DRAWER": 52.86,
  "B 30M/B DRAWER": 102.42,
  "B 30T DRAWER": 57.27,
  "B 33M/B DRAWER": 109.63,
  "B 33T DRAWER": 61.66,
  "B 36M/B DRAWER": 116.82,
  "B 36T DRAWER": 66.14,
  // Roll-out trays
  "B ROT15": 42.99,
  "B ROT15H": 94.82,
  "B ROT18": 47.17,
  "B ROT18H": 103.35,
  "B ROT21": 50.93,
  "B ROT21H": 111.82,
  "B ROT24": 55.14,
  "B ROT24H": 120.85,
  "B ROT27": 59.19,
  "B ROT27H": 129.83,
  "B ROT30": 63.28,
  "B ROT30H": 138.70,
  "B ROT33": 67.36,
  "B ROT33H": 147.62,
  "B ROT36": 71.52,
  "B ROT36H": 156.53,
  // Drawer faces
  "SO DB15-2": 32.84,
  "SO DB15-3": 32.71,
  "SO DB18-2": 39.45,
  "SO DB18-3": 39.30,
  "SO DB21-2": 46.07,
  "SO DB21-3": 45.89,
  "SO DB24-2": 52.78,
  "SO DB24-3": 52.57,
  "SO DB27-2": 59.40,
  "SO DB27-3": 59.16,
  "SO DB30-2": 66.02,
  "SO DB30-3": 65.76,
  "SO DB33-2": 72.64,
  "SO DB33-3": 72.35,
  "SO DB36-2": 79.26,
  "SO DB36-3": 78.94,
  // Drawer and door face sets
  "SO B15": 32.75,
  "SO B18": 39.34,
  "SO B21": 45.97,
  "SO B24": 52.37,
  "SO B27": 58.96,
  "SO B30": 65.55,
  "SO B33": 72.18,
  "SO B36": 78.72,
  // Drawer rails
  "Z SYNC PRO 12": 32.00,
  "Z SYNC PRO 21": 38.75,
  // Fillers and toe kick
  "SO WF396": 39.34,
  "SO WF696": 78.68,
  "SO TK8": 28.98,
  // Closet kits, lighting and touch-up
  "Z CLOSET KIT": 11.56,
  "Z CORNER CLOSET KIT": 14.26,
  "Z LED": 53.94,
  "Z TOUCH UP KIT": 38.50,
  "Z TRANSFORMER": 92.47,
  // Hamper closet parts
  "SO BTC18-FD": 39.34,
  "Z HAMPER18": 635.13,
  // Z HR18: no price yet
};

// A part that is not on the list has no price. The tests check every part the designer can
// order is on it.
export const priceOf = (part) => PRICE_LIST[part] ?? 0;

// Prices are added up in whole cents so totals match the price list to the cent.
export const sumPrices = (lines) => lines.reduce((a, [price, qty]) => a + Math.round(price * 100) * qty, 0) / 100;

export const money = (n) =>
  n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
