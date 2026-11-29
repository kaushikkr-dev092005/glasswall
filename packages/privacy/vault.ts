import { GlassError, type VaultEntry } from '../shared/protocol';

type Sealed = { key: CryptoKey; iv: Uint8Array<ArrayBuffer>; data: ArrayBuffer };

// The key is non-extractable and kept only in this extension document. Nothing is persisted to disk.
export class SessionVault {
  private readonly records = new Map<string, Sealed>();
  private generation = 0;

  async put(id: string, entries: VaultEntry[], signal: AbortSignal) {
    const generation = this.generation;
    const plaintext = new TextEncoder().encode(JSON.stringify(entries));
    try {
      const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(id) }, key, plaintext);
      signal.throwIfAborted();
      if (generation !== this.generation) throw new GlassError('vault_unavailable');
      this.records.set(id, { key, iv, data });
    } finally {
      plaintext.fill(0);
    }
  }

  async read(id: string): Promise<VaultEntry[]> {
    const sealed = this.records.get(id);
    if (!sealed) throw new GlassError('vault_unavailable');
    const decrypted = new Uint8Array(await crypto.subtle.decrypt({
      name: 'AES-GCM', iv: sealed.iv, additionalData: new TextEncoder().encode(id),
    }, sealed.key, sealed.data));
    try {
      if (this.records.get(id) !== sealed) throw new GlassError('vault_unavailable');
      return JSON.parse(new TextDecoder().decode(decrypted)) as VaultEntry[];
    } finally {
      decrypted.fill(0);
    }
  }

  clear() {
    this.generation += 1;
    this.records.clear();
  }
}
