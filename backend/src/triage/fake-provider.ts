import type { ProviderRequest, TriageProvider } from './provider.js';

export const FAKE_OUTPUT = {
  category: 'damaged_item',
  summary: 'Barang diterima dalam keadaan pecah.',
  urgency: 'high',
  suggestedAction: 'Minta foto bukti lalu tinjau pengajuan pembeli.',
  confidence: 0.9,
} as const;

/** Offline test double. Never wired into the running server. */
export class FakeTriageProvider implements TriageProvider {
  readonly name = 'fake';
  readonly model = 'fake-1';
  readonly requests: ProviderRequest[] = [];
  constructor(private readonly respond: (request: ProviderRequest) => Promise<string> | string = () => JSON.stringify(FAKE_OUTPUT)) {}
  async complete(request: ProviderRequest) {
    this.requests.push(request);
    return this.respond(request);
  }
}
