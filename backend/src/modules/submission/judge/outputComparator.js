/**
 * Compares the program's output with the expected output of a test case.
 *
 * Never matters: line endings (\r\n), trailing spaces, trailing blank lines.
 * For lines that are lists / tuples / dicts (they start with [ ( or {), the
 * spaces around brackets, commas and colons never matter either, so
 * "[0, 1]" and "[0,1]" are the same answer.
 *
 *   same after normalising                       -> ACCEPTED
 *   same tokens, different inner spacing/lines   -> PRESENTATION_ERROR
 *   anything else                                -> WRONG_ANSWER
 */
function normalize(s) {
  return String(s || '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => {
      let l = line.replace(/[ \t]+$/g, '');
      if (/^\s*[\[({]/.test(l)) {
        l = l.trim().replace(/\s*([\[\](){},:])\s*/g, '$1');
      }
      return l;
    })
    .join('\n')
    .replace(/\n+$/g, '');
}

function tokens(s) {
  return String(s || '').trim().split(/\s+/).filter(Boolean);
}

function compare(actual, expected) {
  if (normalize(actual) === normalize(expected)) return 'ACCEPTED';

  const a = tokens(actual);
  const e = tokens(expected);
  if (a.length === e.length && a.every((t, i) => t === e[i])) return 'PRESENTATION_ERROR';

  return 'WRONG_ANSWER';
}

module.exports = { compare };
