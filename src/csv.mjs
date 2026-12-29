// Return records keyed by the first row. Preserve spaces and embedded newlines.
export function parseCsv(text) {
  if (typeof text !== 'string') throw new TypeError('Expected CSV text.');
  const input = text.replace(/^\uFEFF/, '').replace(/[\r\n]+$/, '');
  if (!input) return [];

  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  let closed = false;

  for (let i = 0; i <= input.length; i++) {
    const c = input[i];
    if (quoted) {
      if (c === undefined) throw new SyntaxError('Unclosed quoted field.');
      if (c !== '"') field += c;
      else if (input[i + 1] === '"') {
        field += '"';
        i++;
      } else {
        quoted = false;
        closed = true;
      }
    } else if (c === ',' || c === '\r' || c === '\n' || c === undefined) {
      row.push(field);
      field = '';
      closed = false;
      if (c !== ',') {
        rows.push(row);
        row = [];
        if (c === '\r' && input[i + 1] === '\n') i++;
      }
    } else if (closed) {
      throw new SyntaxError('Unexpected character after closing quote.');
    } else if (c === '"') {
      if (field) throw new SyntaxError('Unexpected quote in unquoted field.');
      quoted = true;
    } else {
      field += c;
    }
  }

  const [header, ...records] = rows;
  if (header.some(key => !key.trim()) || new Set(header).size !== header.length) {
    throw new SyntaxError('Column names must be nonempty and unique.');
  }
  return records.map((cells, index) => {
    if (cells.length !== header.length) {
      throw new SyntaxError('Wrong column count in CSV record ' + (index + 2) + '.');
    }
    return Object.fromEntries(header.map((key, column) => [key, cells[column]]));
  });
}
