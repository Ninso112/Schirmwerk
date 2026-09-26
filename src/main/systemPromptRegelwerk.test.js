import { describe, it, expect, vi } from 'vitest';

// Mit geladenem Regelwerk: der PDF-Text kommt in den Prompt, die Kernregeln
// trotzdem vorneweg — gekürzt fehlte sonst der Abschnitt "Kritische Würfe".
vi.mock('electron', () => ({ app: { getAppPath: () => '/tmp' } }));
vi.mock('./settings.js', () => ({ getSettings: () => ({ useCustomPrompt: false, systemPrompt: '' }) }));
vi.mock('./regelwerk.js', () => ({ ladeRegelwerk: async () => '', regelwerkFuerPrompt: () => 'PDF-TEXT: Jeder Charakter hat 100 Lebenspunkte.' }));

const { buildSystemPrompt } = await import('./systemPrompt.js');

describe('Regelwerk im Systemprompt', () => {
  it('enthält den PDF-Text und die Kernregeln zu kritischen Würfen', () => {
    const prompt = buildSystemPrompt({ activeCampaign: 'K' });
    expect(prompt).toContain('PDF-TEXT: Jeder Charakter hat 100 Lebenspunkte.');
    expect(prompt).toContain('Wurf ≤ 10 % des Fähigkeitswerts');
  });
});
