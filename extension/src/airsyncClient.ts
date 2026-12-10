export const HUB_ORIGIN = 'https://devutils-hub.ddumbadmichael.workers.dev';
const API_SYNC_URL = `${HUB_ORIGIN}/api/sync`;

export interface ReceivedExtensionItem {
  id: string;
  kind: 'file' | 'text';
  name: string;
  mime: string;
  size: number;
  text?: string;
  blobUrl?: string;
  timestamp: string;
}

export type SyncStatus = 'initializing' | 'waiting' | 'connected' | 'error';

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.cloudflare.com:3478' },
  { urls: 'stun:stun.l.google.com:19302' }
];

const P2P_CHUNK_SIZE = 256 * 1024; // 256 KB WebRTC binary frames
const P2P_MAX_BUFFER = 4 * 1024 * 1024; // 4 MB high-water mark

function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(b64url: string): Uint8Array {
  let b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4 !== 0) b64 += '=';
  const bin = atob(b64);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

export async function createExtensionSession() {
  const idBytes = crypto.getRandomValues(new Uint8Array(16));
  const sessionId = Array.from(idBytes, (b) => b.toString(16).padStart(2, '0')).join('');
  const cryptoKey = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, [
    'encrypt',
    'decrypt'
  ]);
  const rawKey = new Uint8Array(await crypto.subtle.exportKey('raw', cryptoKey));
  const keyB64 = bytesToBase64Url(rawKey);
  const pairingUri = `${HUB_ORIGIN}/tools/qr-vcard-generator#sync=${sessionId}.${keyB64}`;

  return { sessionId, keyB64, cryptoKey, pairingUri };
}

async function encryptJson(cryptoKey: CryptoKey, payload: unknown) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(JSON.stringify(payload));
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, cryptoKey, encoded);
  return {
    iv: bytesToBase64Url(iv),
    ciphertext: bytesToBase64Url(new Uint8Array(cipher))
  };
}

async function decryptJson<T>(cryptoKey: CryptoKey, ivB64: string, cipherB64: string): Promise<T> {
  const iv = base64UrlToBytes(ivB64);
  const ciphertext = base64UrlToBytes(cipherB64);
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv as unknown as BufferSource },
    cryptoKey,
    ciphertext as unknown as BufferSource
  );
  return JSON.parse(new TextDecoder().decode(plain)) as T;
}

async function decryptBinary(cryptoKey: CryptoKey, frameBuffer: ArrayBuffer): Promise<ArrayBuffer> {
  const view = new Uint8Array(frameBuffer);
  return await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: view.subarray(0, 12) as unknown as BufferSource },
    cryptoKey,
    view.subarray(12) as unknown as BufferSource
  );
}

type ControlPacket =
  | { kind: 'text'; id: string; text: string }
  | { kind: 'file-start'; id: string; name: string; mime: string; size: number }
  | { kind: 'file-end'; id: string }
  | { kind: 'rtc-offer'; sdp: RTCSessionDescriptionInit }
  | { kind: 'rtc-answer'; sdp: RTCSessionDescriptionInit }
  | { kind: 'cast-stop' };

export class ExtensionAirSyncReceiver {
  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;
  private pollTimer: ReturnType<typeof setTimeout> | null = null;
  private isClosed = false;
  private isConnected = false;
  private nextControlSeq = 0;
  private nextBinSeq = 0;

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
      onStatus: (status: SyncStatus, detail?: string) => void;
      onProgress: (pct: number | null, name?: string) => void;
      onItem: (item: ReceivedExtensionItem) => void;
      onRemoteStream?: (stream: MediaStream | null) => void;
    }
  ) {}

  async start(sessionId: string, cryptoKey: CryptoKey) {
    this.cleanup();
    this.isClosed = false;
    this.isConnected = false;
    this.nextControlSeq = 0;
    this.nextBinSeq = 0;
    this.callbacks.onStatus('initializing');

    try {
      const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
      this.pc = pc;

      // Receive live phone screen video stream
      pc.ontrack = (event: RTCTrackEvent) => {
        if (this.isClosed) return;
        const stream = event.streams[0] || new MediaStream([event.track]);
        this.callbacks.onRemoteStream?.(stream);
        event.track.onended = () => {
          if (!this.isClosed) this.callbacks.onRemoteStream?.(null);
        };
      };

      const dc = pc.createDataChannel('airsync-media', { ordered: true });
      dc.binaryType = 'arraybuffer';
      this.dc = dc;

      dc.onopen = () => {
        if (!this.isClosed) {
          this.isConnected = true;
          this.callbacks.onStatus('connected', 'Direct P2P');
        }
      };

      dc.onmessage = (ev) => {
        if (typeof ev.data === 'string') {
          void this.handleControl(JSON.parse(ev.data) as ControlPacket);
        } else if (ev.data instanceof ArrayBuffer) {
          this.appendChunk(ev.data);
        }
      };

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      await new Promise<void>((resolve) => {
        if (pc.iceGatheringState === 'complete') return resolve();
        const done = () => {
          pc.removeEventListener('icegatheringstatechange', onState);
          resolve();
        };
        const onState = () => {
          if (pc.iceGatheringState === 'complete') done();
        };
        pc.addEventListener('icegatheringstatechange', onState);
        setTimeout(done, 3000);
      });

      if (this.isClosed || !pc.localDescription) return;

      const encryptedOffer = await encryptJson(cryptoKey, pc.localDescription);
      const res = await fetch(API_SYNC_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId, role: 'offer', ...encryptedOffer })
      });

      if (!res.ok) {
        const bodyText = await res.text().catch(() => '');
        throw new Error(`Relay HTTP ${res.status}: ${bodyText || API_SYNC_URL}`);
      }

      this.callbacks.onStatus('waiting');

      const poll = async () => {
        if (this.isClosed) return;
        let busy = false;

        try {
          if (!this.isConnected) {
            const pairRes = await fetch(`${API_SYNC_URL}?sessionId=${sessionId}&role=paired`);
            if (pairRes.ok) {
              const pairData = (await pairRes.json()) as {
                ready: boolean;
                iv?: string;
                ciphertext?: string;
              };
              if (pairData.ready && pairData.iv && pairData.ciphertext) {
                await decryptJson(cryptoKey, pairData.iv, pairData.ciphertext);
                this.isConnected = true;
                this.callbacks.onStatus('connected', 'E2E Relay');
                busy = true;
              }
            }
          }

          if (this.pc && !this.pc.remoteDescription) {
            const ansRes = await fetch(`${API_SYNC_URL}?sessionId=${sessionId}&role=answer`);
            if (ansRes.ok) {
              const ansData = (await ansRes.json()) as {
                ready: boolean;
                iv?: string;
                ciphertext?: string;
              };
              if (ansData.ready && ansData.iv && ansData.ciphertext) {
                const desc = await decryptJson<RTCSessionDescriptionInit>(
                  cryptoKey,
                  ansData.iv,
                  ansData.ciphertext
                );
                await this.pc.setRemoteDescription(new RTCSessionDescription(desc));
                busy = true;
              }
            }
          }

          while (!this.isClosed) {
            const seqRes = await fetch(
              `${API_SYNC_URL}?sessionId=${sessionId}&seq=${this.nextControlSeq}`
            );
            if (!seqRes.ok) break;
            const seqData = (await seqRes.json()) as {
              ready: boolean;
              iv?: string;
              ciphertext?: string;
            };
            if (!seqData.ready || !seqData.iv || !seqData.ciphertext) break;

            busy = true;
            const pkt = await decryptJson<ControlPacket>(cryptoKey, seqData.iv, seqData.ciphertext);
            this.nextControlSeq++;
            await this.handleControl(pkt);
          }

          while (!this.isClosed && this.activeFile) {
            const binRes = await fetch(
              `${API_SYNC_URL}?sessionId=${sessionId}&seq=${this.nextBinSeq}&bin=1`
            );
            if (binRes.status !== 200) break;

            busy = true;
            const encBuf = await binRes.arrayBuffer();
            const plainBuf = await decryptBinary(cryptoKey, encBuf);
            this.nextBinSeq++;
            this.appendChunk(plainBuf);
          }
        } catch {
          // Retry on next tick
        }

        if (!this.isClosed) {
          this.pollTimer = setTimeout(poll, busy || this.activeFile ? 60 : 500);
        }
      };

      this.pollTimer = setTimeout(poll, 300);
    } catch (err: unknown) {
      this.callbacks.onStatus('error', err instanceof Error ? err.message : 'AirSync error');
    }
  }

  /**
   * Send a text snippet or URL from PC extension -> Phone over WebRTC P2P
   */
  sendTextToPhone(text: string): void {
    if (!this.dc || this.dc.readyState !== 'open') {
      throw new Error('Wait for "Connected (Direct P2P)" before sending to phone.');
    }
    const id = Math.random().toString(36).slice(2, 9);
    this.dc.send(JSON.stringify({ kind: 'text', id, text } satisfies ControlPacket));
  }

  /**
   * Stream any file from PC extension -> Phone over WebRTC P2P (256 KB binary frames)
   */
  async sendFileToPhone(file: File, onProgress: (pct: number) => void): Promise<void> {
    if (!this.dc || this.dc.readyState !== 'open') {
      throw new Error('Wait for "Connected (Direct P2P)" before sending files to phone.');
    }

    const dc = this.dc;
    const id = Math.random().toString(36).slice(2, 9);
    dc.bufferedAmountLowThreshold = 1024 * 1024;

    dc.send(
      JSON.stringify({
        kind: 'file-start',
        id,
        name: file.name,
        mime: file.type || 'application/octet-stream',
        size: file.size
      } satisfies ControlPacket)
    );

    let offset = 0;
    while (offset < file.size) {
      if (dc.readyState !== 'open') {
        throw new Error('P2P connection closed during transfer');
      }

      if (dc.bufferedAmount > P2P_MAX_BUFFER) {
        await new Promise<void>((resolve) => {
          const onLow = () => {
            dc.removeEventListener('bufferedamountlow', onLow);
            resolve();
          };
          dc.addEventListener('bufferedamountlow', onLow);
        });
      }

      const slice = file.slice(offset, offset + P2P_CHUNK_SIZE);
      const buf = await slice.arrayBuffer();
      dc.send(buf);

      offset += buf.byteLength;
      onProgress(Math.min(100, Math.round((offset / Math.max(1, file.size)) * 100)));
    }

    dc.send(JSON.stringify({ kind: 'file-end', id } satisfies ControlPacket));
  }

  private async handleControl(pkt: ControlPacket) {
    if (pkt.kind === 'rtc-offer' && this.pc && this.dc) {
      await this.pc.setRemoteDescription(new RTCSessionDescription(pkt.sdp));
      const answer = await this.pc.createAnswer();
      await this.pc.setLocalDescription(answer);
      if (this.pc.localDescription && this.dc.readyState === 'open') {
        this.dc.send(
          JSON.stringify({
            kind: 'rtc-answer',
            sdp: this.pc.localDescription
          } satisfies ControlPacket)
        );
      }
      return;
    }

    if (pkt.kind === 'cast-stop') {
      this.callbacks.onRemoteStream?.(null);
      return;
    }

    if (pkt.kind === 'text') {
      this.callbacks.onItem({
        id: pkt.id,
        kind: 'text',
        name: 'Text Snippet',
        mime: 'text/plain',
        size: pkt.text.length,
        text: pkt.text,
        timestamp: new Date().toLocaleTimeString()
      });
    } else if (pkt.kind === 'file-start') {
      this.activeFile = {
        id: pkt.id,
        name: pkt.name,
        mime: pkt.mime,
        size: pkt.size,
        receivedBytes: 0,
        chunks: []
      };
      this.callbacks.onProgress(0, pkt.name);
    } else if (pkt.kind === 'file-end' && this.activeFile && this.activeFile.id === pkt.id) {
      const blob = new Blob(this.activeFile.chunks, { type: this.activeFile.mime });
      const blobUrl = URL.createObjectURL(blob);

      this.callbacks.onItem({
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

  private appendChunk(buf: ArrayBuffer) {
    if (!this.activeFile) return;
    this.activeFile.chunks.push(buf);
    this.activeFile.receivedBytes += buf.byteLength;
    const pct = Math.min(
      100,
      Math.round((this.activeFile.receivedBytes / Math.max(1, this.activeFile.size)) * 100)
    );
    this.callbacks.onProgress(pct, this.activeFile.name);
  }

  cleanup() {
    this.isClosed = true;
    this.callbacks.onRemoteStream?.(null);
    if (this.pollTimer) {
      clearTimeout(this.pollTimer);
      this.pollTimer = null;
    }
    if (this.dc) {
      this.dc.close();
      this.dc = null;
    }
    if (this.pc) {
      this.pc.close();
      this.pc = null;
    }
    this.activeFile = null;
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}