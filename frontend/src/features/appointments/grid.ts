// Every row of the visit table is one grid: time | patient | doctor | status | action | menu. On a
// phone the same cells wrap into a small card instead (time and status on the first line, then
// patient, doctor, action).
export const GRID =
  'md:grid md:grid-cols-[96px_minmax(0,2.4fr)_minmax(0,1.4fr)_180px_140px_44px] md:items-center md:gap-4 md:px-6';
export const ROW = `flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line/60 px-4 py-3 md:min-h-[68px] md:py-2.5 ${GRID}`;
