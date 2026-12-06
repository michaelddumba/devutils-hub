export interface JwtPayload {
  header: Record<string, unknown> | null;
  payload: Record<string, unknown> | null;
  isExpired: boolean;
  expDate: Date | null;
  error: string | null;
}

export function parseJwt(token: string): JwtPayload {
  if (!token.trim()) {
    return { header: null, payload: null, isExpired: false, expDate: null, error: null };
  }
  try {
    const parts = token.trim().split('.');
    if (parts.length !== 3) {
      throw new Error('Invalid JWT format: A valid token must contain 3 dot-separated parts.');
    }

    const decodeSegment = (str: string) => {
      let base64 = str.replace(/-/g, '+').replace(/_/g, '/');
      while (base64.length % 4 !== 0) {
        base64 += '=';
      }
      const binaryString = atob(base64);
      const bytes = Uint8Array.from(binaryString, (c) => c.charCodeAt(0));
      return JSON.parse(new TextDecoder().decode(bytes));
    };

    const header = decodeSegment(parts[0]);
    const payload = decodeSegment(parts[1]);

    let isExpired = false;
    let expDate: Date | null = null;

    if (payload && typeof payload.exp === 'number') {
      expDate = new Date(payload.exp * 1000);
      isExpired = expDate < new Date();
    }

    return { header, payload, isExpired, expDate, error: null };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to parse token payload';
    return { header: null, payload: null, isExpired: false, expDate: null, error: message };
  }
}