// The words at the bottom of the short: who has which colour, and the four parts.
import captions from '../../studio/captions.js';
export const COLOURS = { ratadrabik: '#c2b0ff', boromir: '#ffe7a3', zulaport: '#ea78a6', ring: '#f5a32c' }, C = COLOURS;
export default ctx => captions(ctx, {
  names: [['Ratadrabik of Urborg', C.ratadrabik], ['Ratadrabik', C.ratadrabik], ['Boromir, Warden of the Tower', C.boromir], ['Boromir', C.boromir], ['Zulaport Cutthroat', C.zulaport], ['The Ring', C.ring], ['Ring-bearer', C.ring], ['Ring', C.ring]],
  parts: [['r-name', '1', 'Ratadrabik', C.ratadrabik], ['b-name', '2', 'Boromir', C.boromir], ['how', '3', 'How it works', C.ring], ['win', '4', 'The win', C.zulaport], ['outro']],
});
