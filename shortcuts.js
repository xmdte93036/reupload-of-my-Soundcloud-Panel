// Global shortcuts as Electron accelerators, like "Control+num8".

const ACTIONS = [
  { action: 'playPause', name: 'Play / Pause', keys: 'Control+num8' },
  { action: 'next', name: 'Next', keys: 'Control+num9' },
  { action: 'previous', name: 'Previous', keys: 'Control+num7' },
  { action: 'like', name: 'Save', keys: 'Control+num4' },
];

// KeyboardEvent.code to accelerator, where they differ.
const CODES = {
  NumpadAdd: 'numadd', NumpadSubtract: 'numsub', NumpadMultiply: 'nummult', NumpadDivide: 'numdiv',
  NumpadDecimal: 'numdec', NumpadEnter: 'Return', Enter: 'Return',
  ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right',
  Minus: '-', Equal: '=', Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: "'",
  BracketLeft: '[', BracketRight: ']', Backslash: '\\', Backquote: '`',
  MediaTrackNext: 'MediaNextTrack', MediaTrackPrevious: 'MediaPreviousTrack',
};
const SAME = /^(F\d{1,2}|Space|Tab|Backspace|Delete|Insert|Home|End|PageUp|PageDown|MediaPlayPause|MediaStop)$/;
// These may go without Ctrl, Alt or Win; a plain letter would stop working everywhere else.
const ALONE = /^(F\d{1,2}|Media\w+)$/;

/**
 * What a key press (Electron's before-input-event) is as an accelerator. null for a key that
 * cannot be one, like Shift alone, and '' for one that needs Ctrl, Alt or Win.
 */
function readKeys({ key = '', code = '', control, alt, shift, meta }) {
  const base =
    /^[a-z]$/i.test(key) ? key.toUpperCase() // by letter, so other keyboard layouts work
    : /^Numpad\d$/.test(code) ? `num${code.slice(6)}`
    : /^(Key|Digit).$/.test(code) ? code.slice(-1)
    : CODES[code] ?? (SAME.test(code) ? code : null);
  if (!base) return null;
  if (!control && !alt && !meta && !ALONE.test(base)) return '';
  return [control && 'Control', alt && 'Alt', meta && 'Super', shift && 'Shift', base].filter(Boolean).join('+');
}

const WORDS = { Control: 'Ctrl', Super: 'Win', numadd: 'Numpad +', numsub: 'Numpad -', nummult: 'Numpad *', numdiv: 'Numpad /', numdec: 'Numpad .' };

/** "Ctrl + Numpad 8". */
function keysLabel(keys) {
  return keys.split('+').map((k) => WORDS[k] ?? k.replace(/^num(\d)$/, 'Numpad $1')).join(' + ');
}

module.exports = { ACTIONS, readKeys, keysLabel };
