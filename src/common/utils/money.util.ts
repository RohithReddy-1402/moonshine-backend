export const toPaise = (rupees: number): number => Math.round(rupees * 100);

export const toRupees = (paise: number): number => Math.round(paise) / 100;

export const toRupeesOrNull = (paise: number | null | undefined): number | null =>
  paise === null || paise === undefined ? null : toRupees(paise);

export const applyPercent = (paise: number, percent: number): number =>
  Math.round((paise * (100 - percent)) / 100);

export const percentOff = (listPaise: number, pricePaise: number): number =>
  listPaise > 0 && pricePaise < listPaise ? Math.round(((listPaise - pricePaise) / listPaise) * 100) : 0;

export const formatInr = (paise: number): string =>
  `₹${toRupees(paise).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
