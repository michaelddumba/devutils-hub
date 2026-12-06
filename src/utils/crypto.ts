export function shiftDecimals(raw: string, decimals: number): string {
  const clean = raw.trim().replace(/^0+/, '') || '0';
  if (clean === '0') return '0';
  if (!/^\d+$/.test(clean)) return 'Invalid';

  if (clean.length <= decimals) {
    const padded = clean.padStart(decimals, '0');
    const result = `0.${padded}`.replace(/0+$/, '').replace(/\.$/, '');
    return result || '0';
  } else {
    const whole = clean.slice(0, clean.length - decimals);
    const fraction = clean.slice(clean.length - decimals).replace(/0+$/, '');
    return fraction ? `${whole}.${fraction}` : whole;
  }
}

export function multiplyDecimals(raw: string, decimals: number): string {
  const clean = raw.trim();
  if (!/^\d+(\.\d+)?$/.test(clean)) return '0';
  const [whole, fraction = ''] = clean.split('.');
  const combined = `${whole}${fraction.padEnd(decimals, '0').slice(0, decimals)}`;
  return combined.replace(/^0+/, '') || '0';
}