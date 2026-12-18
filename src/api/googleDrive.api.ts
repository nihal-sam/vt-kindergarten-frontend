export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  webViewLink?: string;
  iconLink?: string;
  parents?: string[];
  trashed?: boolean;
}

export const DRIVE_FOLDER_MIME = 'application/vnd.google-apps.folder';

export function isSafeDriveUrl(url: string | undefined | null): url is string {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

async function parseDriveResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let message = `Google Drive request failed (${res.status})`;
    try {
      const errBody = (await res.json()) as {
        error?: { message?: string; status?: string };
      };
      if (errBody?.error?.message) {
        message = errBody.error.message;
      }
    } catch {
      // Ignore JSON parse failure
    }
    const error = new Error(message) as Error & { status?: number };
    error.status = res.status;
    throw error;
  }
  if (res.status === 204) {
    return {} as T;
  }
  return (await res.json()) as T;
}

function escapeDriveQueryLiteral(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

export async function listDriveFiles(
  accessToken: string,
  options: {
    folderId?: string;
    search?: string;
    mimeFilter?: 'all' | 'folders' | 'pdf' | 'docs' | 'images';
    pageSize?: number;
  } = {}
): Promise<DriveFileItem[]> {
  const { folderId = 'root', search = '', mimeFilter = 'all', pageSize = 50 } = options;

  const clauses: string[] = ['trashed = false'];
  const trimmedSearch = search.trim();
  if (trimmedSearch) {
    clauses.push(`name contains '${escapeDriveQueryLiteral(trimmedSearch)}'`);
  } else {
    clauses.push(`'${escapeDriveQueryLiteral(folderId)}' in parents`);
  }

  if (mimeFilter === 'folders') {
    clauses.push(`mimeType = '${DRIVE_FOLDER_MIME}'`);
  } else if (mimeFilter === 'pdf') {
    clauses.push(`mimeType = 'application/pdf'`);
  } else if (mimeFilter === 'docs') {
    clauses.push(
      `(mimeType = 'application/vnd.google-apps.document' or mimeType = 'application/vnd.google-apps.spreadsheet' or mimeType = 'application/vnd.google-apps.presentation' or mimeType = 'text/csv')`
    );
  } else if (mimeFilter === 'images') {
    clauses.push(`mimeType contains 'image/'`);
  }

  const params = new URLSearchParams({
    q: clauses.join(' and '),
    pageSize: String(pageSize),
    orderBy: 'folder,modifiedTime desc',
    fields:
      'files(id,name,mimeType,size,modifiedTime,webViewLink,iconLink,parents,trashed)',
  });

  const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  const data = await parseDriveResponse<{ files?: DriveFileItem[] }>(res);
  return data.files || [];
}

export async function createDriveFolder(
  accessToken: string,
  name: string,
  parentFolderId = 'root'
): Promise<DriveFileItem> {
  const res = await fetch(
    'https://www.googleapis.com/drive/v3/files?fields=id,name,mimeType,modifiedTime,webViewLink,parents',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: name.trim(),
        mimeType: DRIVE_FOLDER_MIME,
        parents: [parentFolderId],
      }),
    }
  );
  return parseDriveResponse<DriveFileItem>(res);
}

export async function uploadFileToDrive(
  accessToken: string,
  file: Blob,
  filename: string,
  mimeType: string,
  parentFolderId = 'root'
): Promise<DriveFileItem> {
  const metadata = {
    name: filename,
    mimeType: mimeType || 'application/octet-stream',
    parents: [parentFolderId],
  };

  const form = new FormData();
  form.append(
    'metadata',
    new Blob([JSON.stringify(metadata)], { type: 'application/json' })
  );
  form.append('file', file, filename);

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,size,modifiedTime,webViewLink,parents',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      body: form,
    }
  );
  return parseDriveResponse<DriveFileItem>(res);
}

export async function renameDriveFile(
  accessToken: string,
  fileId: string,
  newName: string
): Promise<DriveFileItem> {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=id,name,mimeType,size,modifiedTime,webViewLink,parents`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: newName.trim(),
      }),
    }
  );
  return parseDriveResponse<DriveFileItem>(res);
}

export async function trashDriveFile(
  accessToken: string,
  fileId: string
): Promise<DriveFileItem> {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=id,name,trashed`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        trashed: true,
      }),
    }
  );
  return parseDriveResponse<DriveFileItem>(res);
}

export async function deleteDriveFile(
  accessToken: string,
  fileId: string
): Promise<void> {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
    {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );
  await parseDriveResponse<Record<string, never>>(res);
}
