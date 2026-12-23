// Product barcodes: EAN-13, EAN-8, UPC-A, UPC-E.

function hasValidCheckDigit(code: string): boolean {
  const digits = [...code].map(Number);
  const check = digits.pop();
  // Weights 3, 1, 3… counted from the digit next to the check digit.
  const sum = digits.reverse().reduce((acc, d, i) => acc + d * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}

/** UPC-E is a UPC-A with zeros squeezed out: 8 digits with number system and check digit. */
export function expandUpcE(code: string): string {
  if (!/^[01]\d{7}$/.test(code)) return code;
  const [system, a, b, c, d, e, last, check] = code;
  if (last <= "2") return `${system}${a}${b}${last}0000${c}${d}${e}${check}`;
  if (last === "3") return `${system}${a}${b}${c}00000${d}${e}${check}`;
  if (last === "4") return `${system}${a}${b}${c}${d}00000${e}${check}`;
  return `${system}${a}${b}${c}${d}${e}0000${last}${check}`;
}

/** One spelling per product: 13 digits (UPC-A gets a leading zero) or 8 for EAN-8. null = not a product barcode. */
export function normalizeBarcode(input: string): string | null {
  const code = input.replace(/[\s-]/g, "");
  if (!/^(\d{8}|\d{12,13})$/.test(code) || /^0+$/.test(code) || !hasValidCheckDigit(code)) return null;
  return code.length === 12 ? `0${code}` : code;
}
