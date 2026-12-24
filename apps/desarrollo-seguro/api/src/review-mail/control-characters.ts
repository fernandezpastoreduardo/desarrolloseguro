const TAB = 0x09;
const LINE_FEED = 0x0a;
const CARRIAGE_RETURN = 0x0d;
const NUL = 0x00;
const DELETE = 0x7f;
const FIRST_PRINTABLE = 0x20;

/**
 * Detecta caracteres de control C0 y DEL. Con `allowLineBreaks`, tolera TAB, LF y CR (texto libre con saltos).
 * Se recorre por código y no con expresiones regulares para no depender de escapes de control.
 */
export function containsControlCharacter(value: string, allowLineBreaks = false): boolean {
  for (const character of value) {
    const code = character.codePointAt(0) ?? NUL;
    if (code === DELETE) return true;
    if (code >= FIRST_PRINTABLE) continue;
    if (allowLineBreaks && (code === TAB || code === LINE_FEED || code === CARRIAGE_RETURN)) continue;
    return true;
  }
  return false;
}

/** CR, LF o NUL: lo que rompe una cabecera o un comando SMTP. */
export function containsHeaderBreak(value: string): boolean {
  for (const character of value) {
    const code = character.codePointAt(0) ?? NUL;
    if (code === CARRIAGE_RETURN || code === LINE_FEED || code === NUL) return true;
  }
  return false;
}
