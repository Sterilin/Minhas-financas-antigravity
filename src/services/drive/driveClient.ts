import { SYNC_FILE_NAME } from '@/config/appConfig';
import type { SyncStateFile } from '@/types/schemas';

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';

export interface DriveFileMeta {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime: string;
  size?: string;
}

function authHeaders(accessToken: string): HeadersInit {
  return {
    Authorization: `Bearer ${accessToken}`,
  };
}

function escapeQueryLiteral(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

/**
 * Lista todos os arquivos PDF reais (`mimeType='application/pdf'`) de uma pasta,
 * independentemente de terem ou não a extensão `.pdf` no nome.
 */
export async function listPdfFilesInFolder(
  accessToken: string,
  folderId: string,
): Promise<DriveFileMeta[]> {
  const q = encodeURIComponent(
    `'${escapeQueryLiteral(folderId)}' in parents and mimeType='application/pdf' and trashed=false`,
  );
  const fields = encodeURIComponent('nextPageToken,files(id,name,mimeType,modifiedTime,size)');

  const results: DriveFileMeta[] = [];
  let pageToken: string | undefined;

  do {
    const tokenParam = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '';
    const res = await fetch(
      `${DRIVE_API_BASE}/files?q=${q}&fields=${fields}&pageSize=100${tokenParam}`,
      { headers: authHeaders(accessToken) },
    );

    if (!res.ok) {
      throw new Error(`Falha ao listar arquivos do Google Drive (${res.status}).`);
    }

    const data = (await res.json()) as {
      files?: DriveFileMeta[];
      nextPageToken?: string;
    };

    if (Array.isArray(data.files)) {
      results.push(...data.files);
    }
    pageToken = data.nextPageToken;
  } while (pageToken);

  return results;
}

export async function listStatementFilesInFolder(
  accessToken: string,
  folderId: string,
  includeOfxCsv = false,
): Promise<DriveFileMeta[]> {
  if (!includeOfxCsv) {
    return listPdfFilesInFolder(accessToken, folderId);
  }

  const q = encodeURIComponent(
    `'${escapeQueryLiteral(folderId)}' in parents and trashed=false and mimeType!='application/vnd.google-apps.folder'`,
  );
  const fields = encodeURIComponent('nextPageToken,files(id,name,mimeType,modifiedTime,size)');

  const results: DriveFileMeta[] = [];
  let pageToken: string | undefined;

  do {
    const tokenParam = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '';
    const res = await fetch(
      `${DRIVE_API_BASE}/files?q=${q}&fields=${fields}&pageSize=100${tokenParam}`,
      { headers: authHeaders(accessToken) },
    );
    if (!res.ok) {
      throw new Error(`Falha ao listar arquivos do Google Drive (${res.status}).`);
    }
    const data = (await res.json()) as { files?: DriveFileMeta[]; nextPageToken?: string };
    if (Array.isArray(data.files)) {
      for (const f of data.files) {
        const lower = f.name.toLowerCase();
        if (
          f.mimeType === 'application/pdf' ||
          lower.endsWith('.pdf') ||
          lower.endsWith('.ofx') ||
          lower.endsWith('.qfx') ||
          lower.endsWith('.csv')
        ) {
          results.push(f);
        }
      }
    }
    pageToken = data.nextPageToken;
  } while (pageToken);

  return results;
}

export async function downloadFileArrayBuffer(
  accessToken: string,
  fileId: string,
): Promise<ArrayBuffer> {
  const res = await fetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`, {
    headers: authHeaders(accessToken),
  });
  if (!res.ok) {
    throw new Error(`Falha ao baixar arquivo do Google Drive (${res.status}).`);
  }
  return res.arrayBuffer();
}

export async function uploadFileToFolder(
  accessToken: string,
  folderId: string,
  fileName: string,
  fileBlob: Blob,
  mimeType: string,
): Promise<DriveFileMeta> {
  const metadata = {
    name: fileName,
    mimeType,
    parents: [folderId],
  };

  const form = new FormData();
  form.append(
    'metadata',
    new Blob([JSON.stringify(metadata)], { type: 'application/json' }),
  );
  form.append('file', fileBlob, fileName);

  const res = await fetch(
    `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id,name,mimeType,modifiedTime,size`,
    {
      method: 'POST',
      headers: authHeaders(accessToken),
      body: form,
    },
  );

  if (!res.ok) {
    throw new Error(`Falha ao enviar arquivo para o Google Drive (${res.status}).`);
  }

  return (await res.json()) as DriveFileMeta;
}

export async function uploadPdfToFolder(
  accessToken: string,
  folderId: string,
  fileName: string,
  fileBlob: Blob,
): Promise<DriveFileMeta> {
  return uploadFileToFolder(accessToken, folderId, fileName, fileBlob, 'application/pdf');
}

export async function findOrCreateSyncFolder(
  accessToken: string,
  folderName: string,
): Promise<string> {
  const q = encodeURIComponent(
    `name='${escapeQueryLiteral(folderName)}' and mimeType='application/vnd.google-apps.folder' and trashed=false`,
  );
  const res = await fetch(
    `${DRIVE_API_BASE}/files?q=${q}&fields=files(id,name)&pageSize=5`,
    { headers: authHeaders(accessToken) },
  );
  if (!res.ok) {
    throw new Error(`Falha ao localizar pasta de backup no Drive (${res.status}).`);
  }

  const data = (await res.json()) as { files?: Array<{ id: string; name: string }> };
  if (data.files && data.files.length > 0) {
    return data.files[0].id;
  }

  const createRes = await fetch(`${DRIVE_API_BASE}/files?fields=id,name`, {
    method: 'POST',
    headers: {
      ...authHeaders(accessToken),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: folderName,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });
  if (!createRes.ok) {
    throw new Error(`Falha ao criar pasta de backup no Drive (${createRes.status}).`);
  }

  const created = (await createRes.json()) as { id: string };
  return created.id;
}

export async function findSyncStateFile(
  accessToken: string,
  folderId: string,
): Promise<DriveFileMeta | null> {
  const q = encodeURIComponent(
    `'${escapeQueryLiteral(folderId)}' in parents and name='${escapeQueryLiteral(SYNC_FILE_NAME)}' and trashed=false`,
  );
  const res = await fetch(
    `${DRIVE_API_BASE}/files?q=${q}&fields=files(id,name,mimeType,modifiedTime,size)&pageSize=5`,
    { headers: authHeaders(accessToken) },
  );
  if (!res.ok) {
    throw new Error(`Falha ao procurar arquivo de sincronização (${res.status}).`);
  }

  const data = (await res.json()) as { files?: DriveFileMeta[] };
  return data.files && data.files.length > 0 ? data.files[0] : null;
}

export async function readSyncStateFile(
  accessToken: string,
  folderId: string,
): Promise<{ fileId: string; state: SyncStateFile } | null> {
  const meta = await findSyncStateFile(accessToken, folderId);
  if (!meta) return null;

  const res = await fetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(meta.id)}?alt=media`, {
    headers: authHeaders(accessToken),
  });
  if (!res.ok) {
    throw new Error(`Falha ao ler arquivo de sincronização (${res.status}).`);
  }

  const state = (await res.json()) as SyncStateFile;
  return { fileId: meta.id, state };
}

export async function writeSyncStateFile(
  accessToken: string,
  folderId: string,
  existingFileId: string | null,
  state: SyncStateFile,
): Promise<string> {
  const jsonBlob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });

  if (existingFileId) {
    const res = await fetch(
      `${DRIVE_UPLOAD_BASE}/files/${encodeURIComponent(existingFileId)}?uploadType=media&fields=id`,
      {
        method: 'PATCH',
        headers: {
          ...authHeaders(accessToken),
          'Content-Type': 'application/json',
        },
        body: jsonBlob,
      },
    );
    if (!res.ok) {
      throw new Error(`Falha ao atualizar backup no Google Drive (${res.status}).`);
    }
    const updated = (await res.json()) as { id: string };
    return updated.id;
  }

  const metadata = {
    name: SYNC_FILE_NAME,
    mimeType: 'application/json',
    parents: [folderId],
  };

  const form = new FormData();
  form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
  form.append('file', jsonBlob, SYNC_FILE_NAME);

  const res = await fetch(`${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id`, {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: form,
  });
  if (!res.ok) {
    throw new Error(`Falha ao criar backup no Google Drive (${res.status}).`);
  }
  const created = (await res.json()) as { id: string };
  return created.id;
}

export async function findLegacySheetInFolder(
  accessToken: string,
  folderId: string,
  sheetName: string,
): Promise<DriveFileMeta | null> {
  const q = encodeURIComponent(
    `'${escapeQueryLiteral(folderId)}' in parents and name='${escapeQueryLiteral(sheetName)}' and mimeType='application/vnd.google-apps.spreadsheet' and trashed=false`,
  );
  const res = await fetch(
    `${DRIVE_API_BASE}/files?q=${q}&fields=files(id,name,mimeType,modifiedTime,size)&pageSize=5`,
    { headers: authHeaders(accessToken) },
  );
  if (!res.ok) {
    throw new Error(`Falha ao procurar planilha legado no Drive (${res.status}).`);
  }
  const data = (await res.json()) as { files?: DriveFileMeta[] };
  return data.files && data.files.length > 0 ? data.files[0] : null;
}

export async function exportSheetAsXlsx(
  accessToken: string,
  fileId: string,
): Promise<ArrayBuffer> {
  const mime = encodeURIComponent(
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  );
  const res = await fetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}/export?mimeType=${mime}`,
    { headers: authHeaders(accessToken) },
  );
  if (!res.ok) {
    throw new Error(`Falha ao exportar planilha legado do Drive (${res.status}).`);
  }
  return res.arrayBuffer();
}

export async function findOrCreateSubfolder(
  accessToken: string,
  parentFolderId: string,
  folderName: string,
): Promise<string> {
  const q = encodeURIComponent(
    `'${escapeQueryLiteral(parentFolderId)}' in parents and name='${escapeQueryLiteral(folderName)}' and mimeType='application/vnd.google-apps.folder' and trashed=false`,
  );
  const res = await fetch(`${DRIVE_API_BASE}/files?q=${q}&fields=files(id,name)&pageSize=5`, {
    headers: authHeaders(accessToken),
  });
  if (!res.ok) {
    throw new Error(`Falha ao localizar subpasta no Drive (${res.status}).`);
  }
  const data = (await res.json()) as { files?: Array<{ id: string; name: string }> };
  if (data.files && data.files.length > 0) {
    return data.files[0].id;
  }

  const createRes = await fetch(`${DRIVE_API_BASE}/files?fields=id,name`, {
    method: 'POST',
    headers: {
      ...authHeaders(accessToken),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: folderName,
      mimeType: 'application/vnd.google-apps.folder',
      parents: [parentFolderId],
    }),
  });
  if (!createRes.ok) {
    throw new Error(`Falha ao criar subpasta de imagens no Drive (${createRes.status}).`);
  }
  const created = (await createRes.json()) as { id: string };
  return created.id;
}

export async function uploadImageToFolder(
  accessToken: string,
  folderId: string,
  fileName: string,
  blob: Blob,
  mimeType: string,
): Promise<DriveFileMeta> {
  const metadata = {
    name: fileName,
    mimeType,
    parents: [folderId],
  };

  const form = new FormData();
  form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
  form.append('file', blob, fileName);

  const res = await fetch(
    `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id,name,mimeType,modifiedTime,size`,
    {
      method: 'POST',
      headers: authHeaders(accessToken),
      body: form,
    },
  );
  if (!res.ok) {
    throw new Error(`Falha ao salvar foto da meta no Google Drive (${res.status}).`);
  }
  return (await res.json()) as DriveFileMeta;
}

export async function downloadFileBlob(
  accessToken: string,
  fileId: string,
): Promise<Blob> {
  const res = await fetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`, {
    headers: authHeaders(accessToken),
  });
  if (!res.ok) {
    throw new Error(`Falha ao baixar imagem do Google Drive (${res.status}).`);
  }
  return res.blob();
}

export async function trashDriveFile(
  accessToken: string,
  fileId: string,
): Promise<void> {
  const res = await fetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}`, {
    method: 'PATCH',
    headers: {
      ...authHeaders(accessToken),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ trashed: true }),
  });
  if (!res.ok && res.status !== 404) {
    throw new Error(`Falha ao mover imagem antiga para a Lixeira do Drive (${res.status}).`);
  }
}


