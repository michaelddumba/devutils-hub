export interface ReceivedMediaItem {
  id: string;
  kind: 'file' | 'text';
  name: string;
  mime: string;
  size: number;
  text?: string;
  blobUrl?: string;
  timestamp: string;
  speedMbps?: string;
}

export interface IncomingProgress {
  id: string;
  name: string;
  receivedBytes: number;
  totalBytes: number;
  speedMBps: number;
}

export type P2PConnectionState = 'initializing' | 'waiting' | 'connecting' | 'connected' | 'disconnected' | 'error';
export type SyncTransportMode = 'p2p' | 'relay';

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.cloudflare.com:3478' },
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' }
];

// 256 KB binary frames for WebRTC DataChannel (saturates gigabit / Wi-Fi 6 LAN)
const P2P_CHUNK_SIZE = 256 * 1024;
const P2P_MAX_BUFFER = 4 * 1024 * 1024; // 4 MB high-water mark

// 1.5 MB binary chunks with 4 parallel workers for HTTP/KV fallback
const RELAY_CHUNK_SIZE = 1536 * 1024;
const RELAY_CONCURRENCY = 4;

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

/**
 * Encrypts a raw binary slice into [12-byte IV || AES-GCM Ciphertext] with zero base64 overhead
 */
async function encryptBinaryFrame(cryptoKey: CryptoKey, plainBuffer: ArrayBuffer): Promise<Uint8Array> {
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const cipherBuffer = await window.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, cryptoKey, plainBuffer);
  const combined = new Uint8Array(12 + cipherBuffer.byteLength);
  combined.set(iv, 0);
  combined.set(new Uint8Array(cipherBuffer), 12);
  return combined;
}

async function decryptBinaryFrame(cryptoKey: CryptoKey, frameBuffer: ArrayBuffer): Promise<ArrayBuffer> {
  const view = new Uint8Array(frameBuffer);
  const iv = view.subarray(0, 12);
  const ciphertext = view.subarray(12);
  return await window.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv as unknown as BufferSource },
    cryptoKey,
    ciphertext as unknown as BufferSource
  );
}

type ControlPacket =
  | { kind: 'text'; id: string; text: string }
  | { kind: 'file-start'; id: string; name: string; mime: string; size: number; totalBinaryChunks?: number }
  | { kind: 'file-end'; id: string }
  | { kind: 'rtc-offer'; sdp: RTCSessionDescriptionInit }
  | { kind: 'rtc-answer'; sdp: RTCSessionDescriptionInit }
  | { kind: 'cast-stop' };

function waitForIceGathering(pc: RTCPeerConnection, timeoutMs = 4000): Promise<void> {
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
 * PC Host Controller: Receives high-speed WebRTC P2P binary streams OR pipelined E2E relay chunks
 */
export class PcAirSyncReceiver {
  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;
  private pollTimer: ReturnType<typeof setTimeout> | null = null;
  private isClosed = false;
  private nextControlSeq = 0;
  private nextBinSeq = 0;
  private isConnected = false;
  private transportMode: SyncTransportMode = 'relay';

  private activeFile: {
    id: string;
    name: string;
    mime: string;
    size: number;
    receivedBytes: number;
    startedAt: number;
    chunks: ArrayBuffer[];
  } | null = null;

  constructor(
    private callbacks: {
      onStateChange: (state: P2PConnectionState, detail?: string, mode?: SyncTransportMode) => void;
      onProgress: (progress: IncomingProgress | null) => void;
      onItemReceived: (item: ReceivedMediaItem) => void;
      onRemoteStream?: (stream: MediaStream | null) => void;
    }
  ) {}

  async start(sessionId: string, cryptoKey: CryptoKey): Promise<void> {
    this.cleanup();
    this.isClosed = false;
    this.nextControlSeq = 0;
    this.nextBinSeq = 0;
    this.isConnected = false;
    this.transportMode = 'relay';
    this.callbacks.onStateChange('initializing');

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

    const pollLoop = async () => {
      if (this.isClosed) return;
      let receivedWork = false;

      try {
        if (!this.isConnected) {
          const pairRes = await fetch(`/api/sync?sessionId=${sessionId}&role=paired`);
          if (pairRes.ok) {
            const pairData = (await pairRes.json()) as { ready: boolean; iv?: string; ciphertext?: string };
            if (pairData.ready && pairData.iv && pairData.ciphertext) {
              await decryptSignalingJson(cryptoKey, pairData.iv, pairData.ciphertext);
              this.isConnected = true;
              this.callbacks.onStateChange('connected', undefined, this.transportMode);
              receivedWork = true;
            }
          }
        }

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
              receivedWork = true;
            }
          }
        }

        while (!this.isClosed) {
          const seqRes = await fetch(`/api/sync?sessionId=${sessionId}&seq=${this.nextControlSeq}`);
          if (!seqRes.ok) break;
          const seqData = (await seqRes.json()) as { ready: boolean; iv?: string; ciphertext?: string };
          if (!seqData.ready || !seqData.iv || !seqData.ciphertext) break;

          receivedWork = true;
          const packet = await decryptSignalingJson<ControlPacket>(
            cryptoKey,
            seqData.iv,
            seqData.ciphertext
          );
          this.nextControlSeq++;
          await this.handleControlPacket(packet);
        }

        while (!this.isClosed && this.activeFile) {
          const binRes = await fetch(`/api/sync?sessionId=${sessionId}&seq=${this.nextBinSeq}&bin=1`);
          if (binRes.status !== 200) break;

          receivedWork = true;
          const encryptedFrame = await binRes.arrayBuffer();
          const plainChunk = await decryptBinaryFrame(cryptoKey, encryptedFrame);
          this.nextBinSeq++;
          this.appendBinaryChunk(plainChunk);
        }
      } catch {
        // Retry on next tick
      }

      if (!this.isClosed) {
        const nextDelay = receivedWork || this.activeFile ? 50 : 500;
        this.pollTimer = setTimeout(pollLoop, nextDelay);
      }
    };

    this.pollTimer = setTimeout(pollLoop, 300);
  }

  private async handleControlPacket(packet: ControlPacket) {
    if (packet.kind === 'rtc-offer' && this.pc && this.dc) {
      await this.pc.setRemoteDescription(new RTCSessionDescription(packet.sdp));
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

    if (packet.kind === 'cast-stop') {
      this.callbacks.onRemoteStream?.(null);
      return;
    }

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
        startedAt: performance.now(),
        chunks: []
      };
      this.callbacks.onProgress({
        id: packet.id,
        name: packet.name,
        receivedBytes: 0,
        totalBytes: packet.size,
        speedMBps: 0
      });
    } else if (packet.kind === 'file-end' && this.activeFile && this.activeFile.id === packet.id) {
      const elapsedSec = Math.max(0.05, (performance.now() - this.activeFile.startedAt) / 1000);
      const speedMBps = this.activeFile.size / (1024 * 1024) / elapsedSec;
      const blob = new Blob(this.activeFile.chunks, { type: this.activeFile.mime });
      const blobUrl = URL.createObjectURL(blob);

      this.callbacks.onItemReceived({
        id: this.activeFile.id,
        kind: 'file',
        name: this.activeFile.name,
        mime: this.activeFile.mime,
        size: this.activeFile.size,
        blobUrl,
        timestamp: new Date().toLocaleTimeString(),
        speedMbps: `${speedMBps.toFixed(1)} MB/s`
      });

      this.activeFile = null;
      this.callbacks.onProgress(null);
    }
  }

  private appendBinaryChunk(chunk: ArrayBuffer) {
    if (!this.activeFile) return;
    this.activeFile.chunks.push(chunk);
    this.activeFile.receivedBytes += chunk.byteLength;

    const elapsedSec = Math.max(0.05, (performance.now() - this.activeFile.startedAt) / 1000);
    const speedMBps = this.activeFile.receivedBytes / (1024 * 1024) / elapsedSec;

    this.callbacks.onProgress({
      id: this.activeFile.id,
      name: this.activeFile.name,
      receivedBytes: this.activeFile.receivedBytes,
      totalBytes: this.activeFile.size,
      speedMBps
    });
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
        const msg = JSON.parse(event.data) as ControlPacket;
        void this.handleControlPacket(msg);
      } else if (event.data instanceof ArrayBuffer) {
        this.appendBinaryChunk(event.data);
      }
    };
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

/**
 * Mobile Phone Controller: Two-way WebRTC P2P binary streaming (Phone <-> PC) + Pipelined Relay fallback
 */
export class MobileAirSyncSender {
  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;
  private screenStream: MediaStream | null = null;
  private videoSender: RTCRtpSender | null = null;
  private sessionId = '';
  private cryptoKey: CryptoKey | null = null;
  private nextControlSeq = 0;
  private nextBinSeq = 0;
  private isClosed = false;

  private activeIncomingFile: {
    id: string;
    name: string;
    mime: string;
    size: number;
    receivedBytes: number;
    startedAt: number;
    chunks: ArrayBuffer[];
  } | null = null;

  constructor(
    private callbacks: {
      onStateChange: (state: P2PConnectionState, detail?: string, mode?: SyncTransportMode) => void;
      onIncomingProgress?: (progress: IncomingProgress | null) => void;
      onItemReceived?: (item: ReceivedMediaItem) => void;
      onScreenCastChange?: (isCasting: boolean) => void;
    }
  ) {}

  async connect(sessionId: string, keyB64: string): Promise<void> {
    this.cleanup();
    this.isClosed = false;
    this.sessionId = sessionId;
    this.nextControlSeq = 0;
    this.nextBinSeq = 0;
    this.callbacks.onStateChange('connecting');

    try {
      const cryptoKey = await importSyncKey(keyB64);
      this.cryptoKey = cryptoKey;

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

        channel.onmessage = (msgEvent: MessageEvent) => {
          if (typeof msgEvent.data === 'string') {
            void this.handleIncomingControl(JSON.parse(msgEvent.data) as ControlPacket);
          } else if (msgEvent.data instanceof ArrayBuffer) {
            this.appendIncomingChunk(msgEvent.data);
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

  /**
   * Starts live phone-to-PC screen casting over the existing WebRTC P2P tunnel
   */
  async startScreenCast(): Promise<void> {
    if (!this.pc || !this.dc || this.dc.readyState !== 'open') {
      throw new Error('Wait for "P2P Connected (LAN)" before starting screen cast.');
    }

    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== 'function') {
      throw new Error(
        'Screen capture is not supported in this mobile browser (iOS Safari restricts getDisplayMedia; use Android Chrome/Edge).'
      );
    }

    this.stopScreenCast();

    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: {
        frameRate: { ideal: 30, max: 60 },
        width: { ideal: 1080 }
      },
      audio: false
    });

    const videoTrack = stream.getVideoTracks()[0];
    if (!videoTrack) {
      throw new Error('No screen video track captured.');
    }

    this.screenStream = stream;
    this.videoSender = this.pc.addTrack(videoTrack, stream);

    videoTrack.onended = () => {
      this.stopScreenCast();
    };

    const offer = await this.pc.createOffer();
    await this.pc.setLocalDescription(offer);

    if (this.pc.localDescription) {
      this.dc.send(
        JSON.stringify({
          kind: 'rtc-offer',
          sdp: this.pc.localDescription
        } satisfies ControlPacket)
      );
    }

    this.callbacks.onScreenCastChange?.(true);
  }

  stopScreenCast(): void {
    if (this.screenStream) {
      this.screenStream.getTracks().forEach((t) => t.stop());
      this.screenStream = null;
    }

    if (this.pc && this.videoSender) {
      try {
        this.pc.removeTrack(this.videoSender);
      } catch {
        // Ignore if already closed
      }
      this.videoSender = null;
    }

    if (this.dc && this.dc.readyState === 'open') {
      this.dc.send(JSON.stringify({ kind: 'cast-stop' } satisfies ControlPacket));
    }

    this.callbacks.onScreenCastChange?.(false);
  }

  private async handleIncomingControl(packet: ControlPacket) {
    if (packet.kind === 'rtc-answer' && this.pc) {
      await this.pc.setRemoteDescription(new RTCSessionDescription(packet.sdp));
      return;
    }

    if (packet.kind === 'text') {
      this.callbacks.onItemReceived?.({
        id: packet.id,
        kind: 'text',
        name: 'Text Snippet',
        mime: 'text/plain',
        size: new TextEncoder().encode(packet.text).byteLength,
        text: packet.text,
        timestamp: new Date().toLocaleTimeString()
      });
    } else if (packet.kind === 'file-start') {
      this.activeIncomingFile = {
        id: packet.id,
        name: packet.name,
        mime: packet.mime,
        size: packet.size,
        receivedBytes: 0,
        startedAt: performance.now(),
        chunks: []
      };
      this.callbacks.onIncomingProgress?.({
        id: packet.id,
        name: packet.name,
        receivedBytes: 0,
        totalBytes: packet.size,
        speedMBps: 0
      });
    } else if (
      packet.kind === 'file-end' &&
      this.activeIncomingFile &&
      this.activeIncomingFile.id === packet.id
    ) {
      const elapsedSec = Math.max(
        0.05,
        (performance.now() - this.activeIncomingFile.startedAt) / 1000
      );
      const speedMBps = this.activeIncomingFile.size / (1024 * 1024) / elapsedSec;
      const blob = new Blob(this.activeIncomingFile.chunks, {
        type: this.activeIncomingFile.mime
      });
      const blobUrl = URL.createObjectURL(blob);

      this.callbacks.onItemReceived?.({
        id: this.activeIncomingFile.id,
        kind: 'file',
        name: this.activeIncomingFile.name,
        mime: this.activeIncomingFile.mime,
        size: this.activeIncomingFile.size,
        blobUrl,
        timestamp: new Date().toLocaleTimeString(),
        speedMbps: `${speedMBps.toFixed(1)} MB/s`
      });

      this.activeIncomingFile = null;
      this.callbacks.onIncomingProgress?.(null);
    }
  }
  private appendIncomingChunk(chunk: ArrayBuffer) {
    if (!this.activeIncomingFile) return;
    this.activeIncomingFile.chunks.push(chunk);
    this.activeIncomingFile.receivedBytes += chunk.byteLength;

    const elapsedSec = Math.max(
      0.05,
      (performance.now() - this.activeIncomingFile.startedAt) / 1000
    );
    const speedMBps = this.activeIncomingFile.receivedBytes / (1024 * 1024) / elapsedSec;

    this.callbacks.onIncomingProgress?.({
      id: this.activeIncomingFile.id,
      name: this.activeIncomingFile.name,
      receivedBytes: this.activeIncomingFile.receivedBytes,
      totalBytes: this.activeIncomingFile.size,
      speedMBps
    });
  }

  private async postControlPacket(packet: ControlPacket): Promise<void> {
    if (!this.cryptoKey) throw new Error('Encryption key not initialized');
    const seq = this.nextControlSeq++;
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
      throw new Error('Failed to send control packet');
    }
  }

  async sendText(text: string): Promise<boolean> {
    const id = Math.random().toString(36).slice(2, 9);
    const packet: ControlPacket = { kind: 'text', id, text };

    if (this.dc && this.dc.readyState === 'open') {
      this.dc.send(JSON.stringify(packet));
      return true;
    }

    await this.postControlPacket(packet);
    return true;
  }

  async sendFile(file: File, onProgress: (pct: number) => void): Promise<void> {
    const id = Math.random().toString(36).slice(2, 9);

    // 1. ULTRA-FAST PATH: Direct LAN WebRTC P2P DataChannel (50 - 120 MB/s)
    if (this.dc && this.dc.readyState === 'open') {
      const dc = this.dc;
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
          throw new Error('P2P connection interrupted mid-transfer');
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
        const chunkBuffer = await slice.arrayBuffer();
        dc.send(chunkBuffer);

        offset += chunkBuffer.byteLength;
        onProgress(Math.min(100, Math.round((offset / Math.max(1, file.size)) * 100)));
      }

      dc.send(JSON.stringify({ kind: 'file-end', id } satisfies ControlPacket));
      return;
    }

    // 2. PIPELINED BINARY RELAY FALLBACK (4 parallel 1.5 MB AES-GCM binary streams)
    if (!this.cryptoKey) throw new Error('Encryption key missing');
    const cryptoKey = this.cryptoKey;
    const totalChunks = Math.max(1, Math.ceil(file.size / RELAY_CHUNK_SIZE));
    const baseBinSeq = this.nextBinSeq;
    this.nextBinSeq += totalChunks;

    await this.postControlPacket({
      kind: 'file-start',
      id,
      name: file.name,
      mime: file.type || 'application/octet-stream',
      size: file.size,
      totalBinaryChunks: totalChunks
    });

    let nextChunkIdx = 0;
    let completedBytes = 0;

    const uploadWorker = async () => {
      while (!this.isClosed) {
        const chunkIdx = nextChunkIdx++;
        if (chunkIdx >= totalChunks) break;

        const start = chunkIdx * RELAY_CHUNK_SIZE;
        const end = Math.min(file.size, start + RELAY_CHUNK_SIZE);
        const sliceBuffer = await file.slice(start, end).arrayBuffer();
        const encryptedFrame = await encryptBinaryFrame(cryptoKey, sliceBuffer);

        const seq = baseBinSeq + chunkIdx;
        const res = await fetch(`/api/sync?sessionId=${this.sessionId}&seq=${seq}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/octet-stream' },
          body: encryptedFrame
        });

        if (!res.ok) {
          throw new Error(`Chunk ${chunkIdx} upload failed`);
        }

        completedBytes += sliceBuffer.byteLength;
        onProgress(Math.min(100, Math.round((completedBytes / Math.max(1, file.size)) * 100)));
      }
    };

    const workers = Array.from({ length: Math.min(RELAY_CONCURRENCY, totalChunks) }, () =>
      uploadWorker()
    );
    await Promise.all(workers);

    await this.postControlPacket({ kind: 'file-end', id });
    onProgress(100);
  }

  cleanup() {
    this.isClosed = true;
    this.stopScreenCast();
    if (this.dc) {
      this.dc.close();
      this.dc = null;
    }
    if (this.pc) {
      this.pc.close();
      this.pc = null;
    }
    this.activeIncomingFile = null;
  }
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}