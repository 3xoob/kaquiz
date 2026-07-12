export type Claims = {
  user_id: number;
  email: string;
  exp?: number;
  iat?: number;
};

export function decodeClaims(token: string): Claims | null {
  try {
    const parts = token.split('.');
    if (parts.length < 2) return null;
    const payload = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = payload.padEnd(payload.length + (4 - (payload.length % 4)) % 4, '=');
    const decoded = base64Decode(padded);
    const data = JSON.parse(decoded);
    return data as Claims;
  } catch {
    return null;
  }
}

function base64Decode(input: string): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=';
  let str = '';
  let i = 0;
  let c1: number;
  let c2: number;
  let c3: number;
  let c4: number;

  while (i < input.length) {
    c1 = chars.indexOf(input.charAt(i++));
    c2 = chars.indexOf(input.charAt(i++));
    c3 = chars.indexOf(input.charAt(i++));
    c4 = chars.indexOf(input.charAt(i++));

    const b1 = (c1 << 2) | (c2 >> 4);
    const b2 = ((c2 & 15) << 4) | (c3 >> 2);
    const b3 = ((c3 & 3) << 6) | c4;

    str += String.fromCharCode(b1);
    if (c3 !== 64) str += String.fromCharCode(b2);
    if (c4 !== 64) str += String.fromCharCode(b3);
  }
  return str;
}
