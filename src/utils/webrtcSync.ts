export interface ReceivedMediaItem {
  id: string;
  kind: 'file' | 'text';
  name: string;
  mime: string;
  size: number;
  text?: string;
  blobUrl?: string;
  timestamp: string;
}

export interface IncomingProgress {
  id: string;
  name: string;
  receivedBytes: number;
  totalBytes: number;
}

export type P2PConnectionState = 'initializing' | 'waiting' | 'connecting' | 'connected' | 'disconnected' | 'error';
export type SyncTransportMode = 'p2p' | 'relay';

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.cloudflare.com:3478' },
  { urls: 'stun:stun.l.google.com:19302' }
];

const P2P_CHUNK_SIZE = 64 * 1024; // 64 KB for WebRTC DataChannel
const RELAY_CHUNK_SIZE = 384 * 1024; // 384 KB for E2E encrypted HTTP/KV fallback

const SYNC_SESSION_RE = /^[a-f0-9]{16,64}$/i;
const SYNC_KEY_RE = /^[A-Za-z0-9\-_]{20,128}$/;

export function parseAirSyncPayload(raw: string): { sessionId: string; keyB64: string } | null {
  const trimmed = (raw || '').trim();
  if (!trimmed) return null;

  let token = trimmed;
  const hashIdx = trimmed.indexOf('#sync=');
  if (hashIdx !== -1) {
    token = trimmed.slice(hashIdx + 6);
  } else if (trimmed.startsWith('sync=')) {
    token = trimmed.slice(5);
  }

  const [sessionId, keyB64] = token.split('.');
  if (!sessionId || !keyB64) return null;
  if (!SYNC_SESSION_RE.test(sessionId) || !SYNC_KEY_RE.test(keyB64)) return null;

  return { sessionId, keyB64 };
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    bin += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function base64UrlToBytes(b64url: string): Uint8Array {
  let b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4 !== 0) b64 += '=';
  const bin = atob(b64);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

export async function generateSyncCredentials(): Promise<{
  sessionId: string;
  keyB64: string;
  cryptoKey: CryptoKey;
}> {
  const idBytes = window.crypto.getRandomValues(new Uint8Array(16));
  const sessionId = Array.from(idBytes, (b) => b.toString(16).padStart(2, '0')).join('');
  const cryptoKey = await window.crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, [
    'encrypt',
    'decrypt'
  ]);
  const rawKey = new Uint8Array(await window.crypto.subtle.exportKey('raw', cryptoKey));
  return { sessionId, keyB64: bytesToBase64Url(rawKey), cryptoKey };
}

export async function importSyncKey(keyB64: string): Promise<CryptoKey> {
  const rawBytes = base64UrlToBytes(keyB64);
  return await window.crypto.subtle.importKey(
    'raw',
    rawBytes as unknown as BufferSource,
    { name: 'AES-GCM' },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptSignalingJson(
  cryptoKey: CryptoKey,
  payload: unknown
): Promise<{ iv: string; ciphertext: string }> {
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(JSON.stringify(payload));
  const cipherBuffer = await window.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, cryptoKey, encoded);
  return {
    iv: bytesToBase64Url(iv),
    ciphertext: bytesToBase64Url(new Uint8Array(cipherBuffer))
  };
}

export async function decryptSignalingJson<T>(
  cryptoKey: CryptoKey,
  ivB64: string,
  cipherB64: string
): Promise<T> {
  const iv = base64UrlToBytes(ivB64);
  const ciphertext = base64UrlToBytes(cipherB64);
  const plainBuf = await window.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv as unknown as BufferSource },
    cryptoKey,
    ciphertext as unknown as BufferSource
  );
  return JSON.parse(new TextDecoder().decode(plainBuf)) as T;
}

type RelayPacket =
  | { kind: 'text'; id: string; text: string }
  | { kind: 'file-start'; id: string; name: string; mime: string; size: number }
  | { kind: 'file-chunk'; id: string; dataB64: string }
  | { kind: 'file-end'; id: string };

function waitForIceGathering(pc: RTCPeerConnection, timeoutMs = 1800): Promise<void> {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();

  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      pc.removeEventListener('icegatheringstatechange', onStateChange);
      resolve();
    };

    const onStateChange = () => {
      if (pc.iceGatheringState === 'complete') finish();
    };

    pc.addEventListener('icegatheringstatechange', onStateChange);
    setTimeout(finish, timeoutMs);
  });
}

/**
 * PC Host Controller: Receives media/text over WebRTC P2P OR E2E Encrypted Relay seamlessly
 */
export class PcAirSyncReceiver {
  private pc: RTCPeerConnection | null = null;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private isClosed = false;
  private isPolling = false;
  private nextSeq = 0;
  private isConnected = false;
  private transportMode: SyncTransportMode = 'relay';

  private activeFile: {
    id: string;
    name: string;
    mime: string;
    size: number;
    receivedBytes: number;
    chunks: ArrayBuffer[];
  } | null = null;

  constructor(
    private callbacks: {
      onStateChange: (state: P2PConnectionState, detail?: string, mode?: SyncTransportMode) => void;
      onProgress: (progress: IncomingProgress | null) => void;
      onItemReceived: (item: ReceivedMediaItem) => void;
    }
  ) {}

  async start(sessionId: string, cryptoKey: CryptoKey): Promise<void> {
    this.cleanup();
    this.isClosed = false;
    this.nextSeq = 0;
    this.isConnected = false;
    this.transportMode = 'relay';
    this.callbacks.onStateChange('initializing');

    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    this.pc = pc;

    const dc = pc.createDataChannel('airsync-media', { ordered: true });
    dc.binaryType = 'arraybuffer';
    this.attachDataChannel(dc);

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await waitForIceGathering(pc);

    if (this.isClosed || !pc.localDescription) return;

    const encryptedOffer = await encryptSignalingJson(cryptoKey, pc.localDescription);
    const postRes = await fetch('/api/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId,
        role: 'offer',
        ...encryptedOffer
      })
    });

    if (!postRes.ok) {
      this.callbacks.onStateChange('error', 'Failed to publish signaling offer');
      return;
    }

    this.callbacks.onStateChange('waiting');

    // Unified poll loop: checks for pairing handshake, WebRTC answer, and sequential relay packets
    this.pollTimer = setInterval(async () => {
      if (this.isClosed || this.isPolling) return;
      this.isPolling = true;

      try {
        // 1. Check for instant pairing notification
        if (!this.isConnected) {
          const pairRes = await fetch(`/api/sync?sessionId=${sessionId}&role=paired`);
          if (pairRes.ok) {
            const pairData = (await pairRes.json()) as { ready: boolean; iv?: string; ciphertext?: string };
            if (pairData.ready && pairData.iv && pairData.ciphertext) {
              await decryptSignalingJson(cryptoKey, pairData.iv, pairData.ciphertext);
              this.isConnected = true;
              this.callbacks.onStateChange('connected', undefined, this.transportMode);
            }
          }
        }

        // 2. Check for WebRTC SDP Answer (upgrades transport to direct P2P if firewall permits)
        if (this.pc && !this.pc.remoteDescription) {
          const ansRes = await fetch(`/api/sync?sessionId=${sessionId}&role=answer`);
          if (ansRes.ok) {
            const ansData = (await ansRes.json()) as { ready: boolean; iv?: string; ciphertext?: string };
            if (ansData.ready && ansData.iv && ansData.ciphertext) {
              const answerDesc = await decryptSignalingJson<RTCSessionDescriptionInit>(
                cryptoKey,
                ansData.iv,
                ansData.ciphertext
              );
              await this.pc.setRemoteDescription(new RTCSessionDescription(answerDesc));
            }
          }
        }

        // 3. Drain any sequential E2E encrypted relay packets (seq = 0, 1, 2...)
        while (!this.isClosed) {
          const seqRes = await fetch(`/api/sync?sessionId=${sessionId}&seq=${this.nextSeq}`);
          if (!seqRes.ok) break;
          const seqData = (await seqRes.json()) as { ready: boolean; iv?: string; ciphertext?: string };
          if (!seqData.ready || !seqData.iv || !seqData.ciphertext) break;

          if (!this.isConnected) {
            this.isConnected = true;
            this.callbacks.onStateChange('connected', undefined, this.transportMode);
          }

          const packet = await decryptSignalingJson<RelayPacket>(
            cryptoKey,
            seqData.iv,
            seqData.ciphertext
          );
          this.nextSeq++;
          this.handleIncomingPacket(packet);
        }
      } catch {
        // Retry cleanly on next tick
      } finally {
        this.isPolling = false;
      }
    }, 1000);
  }

  private handleIncomingPacket(packet: RelayPacket) {
    if (packet.kind === 'text') {
      this.callbacks.onItemReceived({
        id: packet.id,
        kind: 'text',
        name: 'Text Snippet',
        mime: 'text/plain',
        size: new TextEncoder().encode(packet.text).byteLength,
        text: packet.text,
        timestamp: new Date().toLocaleTimeString()
      });
    } else if (packet.kind === 'file-start') {
      this.activeFile = {
        id: packet.id,
        name: packet.name,
        mime: packet.mime,
        size: packet.size,
        receivedBytes: 0,
        chunks: []
      };
      this.callbacks.onProgress({
        id: packet.id,
        name: packet.name,
        receivedBytes: 0,
        totalBytes: packet.size
      });
    } else if (packet.kind === 'file-chunk' && this.activeFile && this.activeFile.id === packet.id) {
      const bytes = base64UrlToBytes(packet.dataB64);
      const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
      this.activeFile.chunks.push(buffer);
      this.activeFile.receivedBytes += buffer.byteLength;
      this.callbacks.onProgress({
        id: this.activeFile.id,
        name: this.activeFile.name,
        receivedBytes: this.activeFile.receivedBytes,
        totalBytes: this.activeFile.size
      });
    } else if (packet.kind === 'file-end' && this.activeFile && this.activeFile.id === packet.id) {
      const blob = new Blob(this.activeFile.chunks, { type: this.activeFile.mime });
      const blobUrl = URL.createObjectURL(blob);

      this.callbacks.onItemReceived({
        id: this.activeFile.id,
        kind: 'file',
        name: this.activeFile.name,
        mime: this.activeFile.mime,
        size: this.activeFile.size,
        blobUrl,
        timestamp: new Date().toLocaleTimeString()
      });

      this.activeFile = null;
      this.callbacks.onProgress(null);
    }
  }

  private attachDataChannel(dc: RTCDataChannel) {
    dc.onopen = () => {
      if (this.isClosed) return;
      this.isConnected = true;
      this.transportMode = 'p2p';
      this.callbacks.onStateChange('connected', undefined, 'p2p');
    };

    dc.onmessage = (event: MessageEvent) => {
      if (typeof event.data === 'string') {
        const msg = JSON.parse(event.data) as RelayPacket;
        this.handleIncomingPacket(msg);
      } else if (event.data instanceof ArrayBuffer && this.activeFile) {
        this.activeFile.chunks.push(event.data);
        this.activeFile.receivedBytes += event.data.byteLength;
        this.callbacks.onProgress({
          id: this.activeFile.id,
          name: this.activeFile.name,
          receivedBytes: this.activeFile.receivedBytes,
          totalBytes: this.activeFile.size
        });
      }
    };
  }

  cleanup() {
    this.isClosed = true;
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    if (this.pc) {
      this.pc.close();
      this.pc = null;
    }
    this.activeFile = null;
  }
}

/**
 * Mobile Phone Sender: Pairs immediately via E2E Encrypted Relay and upgrades to WebRTC P2P if available
 */
export class MobileAirSyncSender {
  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;
  private sessionId = '';
  private cryptoKey: CryptoKey | null = null;
  private nextSeq = 0;
  private isClosed = false;

  constructor(
    private callbacks: {
      onStateChange: (state: P2PConnectionState, detail?: string, mode?: SyncTransportMode) => void;
    }
  ) {}

  async connect(sessionId: string, keyB64: string): Promise<void> {
    this.cleanup();
    this.isClosed = false;
    this.sessionId = sessionId;
    this.nextSeq = 0;
    this.callbacks.onStateChange('connecting');

    try {
      const cryptoKey = await importSyncKey(keyB64);
      this.cryptoKey = cryptoKey;

      // 1. Verify PC's active Offer exists
      const offerRes = await fetch(`/api/sync?sessionId=${sessionId}&role=offer`);
      if (!offerRes.ok) throw new Error('Unable to reach Air Sync relay');

      const offerData = (await offerRes.json()) as {
        ready: boolean;
        iv?: string;
        ciphertext?: string;
      };

      if (!offerData.ready || !offerData.iv || !offerData.ciphertext) {
        throw new Error('QR session expired. Tap "New Session" on your PC and scan again.');
      }

      const offerDesc = await decryptSignalingJson<RTCSessionDescriptionInit>(
        cryptoKey,
        offerData.iv,
        offerData.ciphertext
      );

      // 2. Send instant encrypted "paired" confirmation so gallery & file buttons unlock immediately!
      const encryptedPair = await encryptSignalingJson(cryptoKey, { pairedAt: Date.now() });
      const pairPost = await fetch('/api/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId,
          role: 'paired',
          ...encryptedPair
        })
      });

      if (!pairPost.ok) throw new Error('Pairing handshake failed');

      if (!this.isClosed) {
        this.callbacks.onStateChange('connected', undefined, 'relay');
      }

      // 3. Upgrade to direct WebRTC P2P tunnel in the background when UDP is permitted
      const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
      this.pc = pc;

      pc.ondatachannel = (event) => {
        const channel = event.channel;
        channel.binaryType = 'arraybuffer';
        this.dc = channel;

        channel.onopen = () => {
          if (!this.isClosed) {
            this.callbacks.onStateChange('connected', undefined, 'p2p');
          }
        };
      };

      await pc.setRemoteDescription(new RTCSessionDescription(offerDesc));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await waitForIceGathering(pc);

      if (this.isClosed || !pc.localDescription) return;

      const encryptedAnswer = await encryptSignalingJson(cryptoKey, pc.localDescription);
      await fetch('/api/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId,
          role: 'answer',
          ...encryptedAnswer
        })
      });
    } catch (err: unknown) {
      this.callbacks.onStateChange(
        'error',
        err instanceof Error ? err.message : 'Failed to pair with PC'
      );
    }
  }

  private async postRelayPacket(packet: RelayPacket): Promise<void> {
    if (!this.cryptoKey) throw new Error('Encryption key not initialized');
    const seq = this.nextSeq++;
    const encrypted = await encryptSignalingJson(this.cryptoKey, packet);

    const res = await fetch('/api/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: this.sessionId,
        seq,
        ...encrypted
      })
    });

    if (!res.ok) {
      throw new Error('Failed to send encrypted chunk to PC');
    }
  }

  async sendText(text: string): Promise<boolean> {
    const id = Math.random().toString(36).slice(2, 9);
    const packet: RelayPacket = { kind: 'text', id, text };

    if (this.dc && this.dc.readyState === 'open') {
      this.dc.send(JSON.stringify(packet));
      return true;
    }

    await this.postRelayPacket(packet);
    return true;
  }

  async sendFile(file: File, onProgress: (pct: number) => void): Promise<void> {
    const id = Math.random().toString(36).slice(2, 9);
    const startPacket: RelayPacket = {
      kind: 'file-start',
      id,
      name: file.name,
      mime: file.type || 'application/octet-stream',
      size: file.size
    };

    // Fast-path: Direct WebRTC P2P DataChannel
    if (this.dc && this.dc.readyState === 'open') {
      const dc = this.dc;
      dc.bufferedAmountLowThreshold = 256 * 1024;
      dc.send(JSON.stringify(startPacket));

      let offset = 0;
      while (offset < file.size) {
        if (dc.readyState !== 'open') {
          throw new Error('P2P connection interrupted mid-transfer');
        }

        if (dc.bufferedAmount > 1024 * 1024) {
          await new Promise<void>((resolve) => {
            const onLow = () => {
              dc.removeEventListener('bufferedamountlow', onLow);
              resolve();
            };
            dc.addEventListener('bufferedamountlow', onLow);
          });
        }

        const slice = file.slice(offset, offset + P2P_CHUNK_SIZE);
        const chunkBuffer = await slice.arrayBuffer();
        dc.send(chunkBuffer);

        offset += chunkBuffer.byteLength;
        onProgress(Math.min(100, Math.round((offset / Math.max(1, file.size)) * 100)));
      }

      dc.send(JSON.stringify({ kind: 'file-end', id }));
      return;
    }

    // Fallback path: E2E Encrypted Chunked Relay (works through any firewall / NAT)
    await this.postRelayPacket(startPacket);

    let offset = 0;
    while (offset < file.size) {
      if (this.isClosed) throw new Error('Transfer cancelled');

      const slice = file.slice(offset, offset + RELAY_CHUNK_SIZE);
      const chunkBuffer = await slice.arrayBuffer();
      const dataB64 = bytesToBase64Url(new Uint8Array(chunkBuffer));

      await this.postRelayPacket({
        kind: 'file-chunk',
        id,
        dataB64
      });

      offset += chunkBuffer.byteLength;
      onProgress(Math.min(100, Math.round((offset / Math.max(1, file.size)) * 100)));
    }

    await this.postRelayPacket({ kind: 'file-end', id });
    onProgress(100);
  }

  cleanup() {
    this.isClosed = true;
    if (this.dc) {
      this.dc.close();
      this.dc = null;
    }
    if (this.pc) {
      this.pc.close();
      this.pc = null;
    }
  }
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}