import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listPdfFilesInFolder } from '@/services/drive/driveClient';
import { mergeManualOverrides } from '@/services/sync/syncOrchestrator';

describe('Google Drive & Merge de Sincronização', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('lista arquivos pelo mimeType application/pdf mesmo sem extensão .pdf no nome', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          files: [
            {
              id: 'file-1',
              name: 'Banco-Brad-mai-26',
              mimeType: 'application/pdf',
              modifiedTime: '2026-05-30T12:00:00Z',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const files = await listPdfFilesInFolder('fake-token', 'folder-123');
    expect(files).toHaveLength(1);
    expect(files[0].name).toBe('Banco-Brad-mai-26');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const calledUrl = String(fetchMock.mock.calls[0][0]);
    expect(decodeURIComponent(calledUrl)).toContain("mimeType='application/pdf'");
  });

  it('mescla ajustes manuais mantendo sempre o carimbo updatedAt mais recente', () => {
    const merged = mergeManualOverrides(
      {
        tx1: { category: 'Mercado', updatedAt: '2026-05-10T10:00:00Z' },
        tx2: { category: 'Lazer', updatedAt: '2026-05-12T10:00:00Z' },
      },
      {
        tx1: { category: 'Restaurante', updatedAt: '2026-05-11T10:00:00Z' },
        tx2: { category: 'Outros', updatedAt: '2026-05-09T10:00:00Z' },
        tx3: { category: 'Transporte', updatedAt: '2026-05-12T11:00:00Z' },
      },
    );

    expect(merged.tx1.category).toBe('Restaurante');
    expect(merged.tx2.category).toBe('Lazer');
    expect(merged.tx3.category).toBe('Transporte');
  });
});
