import React, { useCallback, useEffect, useState } from 'react';
import {
  ChevronRight,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderPlus,
  Image as ImageIcon,
  LogOut,
  Pencil,
  RefreshCw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import type { User as FirebaseUser } from 'firebase/auth';
import {
  createDriveFolder,
  DRIVE_FOLDER_MIME,
  isSafeDriveUrl,
  listDriveFiles,
  renameDriveFile,
  trashDriveFile,
  uploadFileToDrive,
  type DriveFileItem,
} from '../../api/googleDrive.api';
import {
  clearGoogleDriveAccessToken,
  getCurrentGoogleUser,
  getGoogleDriveAccessToken,
  googleDriveSignIn,
  googleDriveSignOut,
  initGoogleDriveAuth,
} from '../../lib/googleDriveAuth';
import { GoogleSignInButton } from '../../components/shared/GoogleSignInButton';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { EmptyState, TableSkeleton } from '../../components/ui/Feedback';
import { useAppearance } from '../../context/AppearanceContext';

interface FolderCrumb {
  id: string;
  name: string;
}

type MimeFilter = 'all' | 'folders' | 'pdf' | 'docs' | 'images';

function formatFileSize(sizeStr?: string): string {
  if (!sizeStr) return '—';
  const bytes = Number(sizeStr);
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatModifiedDate(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function getFileIcon(mimeType: string) {
  if (mimeType === DRIVE_FOLDER_MIME) {
    return <Folder className="h-4 w-4 text-amber-500 shrink-0" />;
  }
  if (mimeType.startsWith('image/')) {
    return <ImageIcon className="h-4 w-4 text-emerald-600 shrink-0" />;
  }
  if (
    mimeType.includes('spreadsheet') ||
    mimeType === 'text/csv'
  ) {
    return <FileSpreadsheet className="h-4 w-4 text-teal-600 shrink-0" />;
  }
  return <FileText className="h-4 w-4 text-sky-600 shrink-0" />;
}

export function GoogleDrivePage() {
  const { activeColor } = useAppearance();
  const [needsAuth, setNeedsAuth] = useState<boolean>(() => !getGoogleDriveAccessToken());
  const [googleUser, setGoogleUser] = useState<FirebaseUser | null>(() => getCurrentGoogleUser());
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  const [breadcrumbs, setBreadcrumbs] = useState<FolderCrumb[]>([
    { id: 'root', name: 'My Drive' },
  ]);
  const currentFolder = breadcrumbs[breadcrumbs.length - 1];

  const [searchQuery, setSearchQuery] = useState('');
  const [mimeFilter, setMimeFilter] = useState<MimeFilter>('all');
  const [files, setFiles] = useState<DriveFileItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [uploading, setUploading] = useState(false);

  const [renameTarget, setRenameTarget] = useState<DriveFileItem | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [renameConfirmStep, setRenameConfirmStep] = useState(false);
  const [renaming, setRenaming] = useState(false);

  const [trashTarget, setTrashTarget] = useState<DriveFileItem | null>(null);
  const [trashing, setTrashing] = useState(false);

  const handleAuthExpired = useCallback(() => {
    clearGoogleDriveAccessToken();
    setNeedsAuth(true);
    setFiles([]);
  }, []);

  const loadFiles = useCallback(async () => {
    const token = getGoogleDriveAccessToken();
    if (!token) {
      setNeedsAuth(true);
      return;
    }

    setLoading(true);
    setErrorMessage(null);
    try {
      const items = await listDriveFiles(token, {
        folderId: currentFolder.id,
        search: searchQuery,
        mimeFilter,
      });
      setFiles(items);
    } catch (err) {
      const status = (err as { status?: number })?.status;
      if (status === 401) {
        handleAuthExpired();
        toast.info('Your Google Drive session expired. Please sign in with Google again.');
      } else {
        setErrorMessage(
          err instanceof Error ? err.message : 'Unable to load Google Drive files.'
        );
      }
    } finally {
      setLoading(false);
    }
  }, [currentFolder.id, searchQuery, mimeFilter, handleAuthExpired]);

  useEffect(() => {
    const unsubscribe = initGoogleDriveAuth(
      (user) => {
        setGoogleUser(user);
        setNeedsAuth(false);
      },
      (user) => {
        setGoogleUser(user);
        setNeedsAuth(true);
      }
    );
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!needsAuth && getGoogleDriveAccessToken()) {
      void loadFiles();
    }
  }, [needsAuth, loadFiles]);

  const handleGoogleSignIn = async () => {
    setIsLoggingIn(true);
    try {
      const result = await googleDriveSignIn();
      setGoogleUser(result.user);
      setNeedsAuth(false);
      toast.success(`Connected Google Drive (${result.user.email || 'Google Account'})`);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Unable to sign in with Google.'
      );
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleGoogleDisconnect = async () => {
    await googleDriveSignOut();
    setGoogleUser(null);
    setNeedsAuth(true);
    setFiles([]);
    setBreadcrumbs([{ id: 'root', name: 'My Drive' }]);
    toast.success('Disconnected Google Drive.');
  };

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = getGoogleDriveAccessToken();
    if (!token) {
      handleAuthExpired();
      return;
    }
    if (!newFolderName.trim()) {
      toast.error('Enter a folder name.');
      return;
    }

    setCreatingFolder(true);
    try {
      const created = await createDriveFolder(token, newFolderName, currentFolder.id);
      toast.success(`Created folder "${created.name}"`);
      setNewFolderName('');
      setNewFolderOpen(false);
      await loadFiles();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to create folder.');
    } finally {
      setCreatingFolder(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const token = getGoogleDriveAccessToken();
    if (!token) {
      handleAuthExpired();
      return;
    }

    setUploading(true);
    try {
      const uploaded = await uploadFileToDrive(
        token,
        file,
        file.name,
        file.type || 'application/octet-stream',
        currentFolder.id
      );
      toast.success(`Uploaded "${uploaded.name}" to Google Drive.`);
      await loadFiles();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to upload file.');
    } finally {
      setUploading(false);
    }
  };

  const handleConfirmRename = async () => {
    if (!renameTarget) return;
    const token = getGoogleDriveAccessToken();
    if (!token) {
      handleAuthExpired();
      return;
    }
    const trimmed = renameDraft.trim();
    if (!trimmed) {
      toast.error('Enter a valid file or folder name.');
      return;
    }

    setRenaming(true);
    try {
      const updated = await renameDriveFile(token, renameTarget.id, trimmed);
      toast.success(`Renamed to "${updated.name}".`);
      setRenameTarget(null);
      setRenameDraft('');
      setRenameConfirmStep(false);
      await loadFiles();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to rename item.');
    } finally {
      setRenaming(false);
    }
  };

  const handleConfirmTrash = async () => {
    if (!trashTarget) return;
    const token = getGoogleDriveAccessToken();
    if (!token) {
      handleAuthExpired();
      return;
    }

    setTrashing(true);
    try {
      await trashDriveFile(token, trashTarget.id);
      toast.success(`Moved "${trashTarget.name}" to Google Drive Trash.`);
      setTrashTarget(null);
      await loadFiles();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to move item to Trash.');
    } finally {
      setTrashing(false);
    }
  };

  if (needsAuth) {
    return (
      <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-2xl p-8 sm:p-10 shadow-sm max-w-2xl mx-auto text-center space-y-5">
        <div className="mx-auto h-14 w-14 rounded-2xl bg-[var(--app-accent-soft)] border border-[var(--app-accent-border)] flex items-center justify-center">
          <Folder className="h-7 w-7 text-[var(--app-accent)]" />
        </div>
        <div className="space-y-2">
          <h2 className="font-display text-xl font-bold text-[var(--app-text-primary)]">
            Connect Google Drive for School Files
          </h2>
          <p className="text-sm text-[var(--app-text-secondary)] leading-relaxed max-w-lg mx-auto">
            With your permission, sign in with Google to browse folders, organize school circulars,
            and upload or back up attendance sheets directly in Google Drive.
          </p>
        </div>

        <div className="flex justify-center pt-1">
          <GoogleSignInButton
            onClick={handleGoogleSignIn}
            disabled={isLoggingIn}
            label={isLoggingIn ? 'Connecting to Google...' : 'Sign in with Google'}
          />
        </div>

        <p className="text-xs text-[var(--app-text-muted)]">
          Your Google connection stays in session memory and is cleared automatically when you sign out.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & Google Account Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-[var(--app-text-primary)]">
            Google Drive School Files
          </h2>
          <p className="text-sm text-[var(--app-text-muted)] mt-0.5">
            {googleUser?.email
              ? `Connected as ${googleUser.email}`
              : 'Connected to Google Drive'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setNewFolderName('');
              setNewFolderOpen(true);
            }}
          >
            <FolderPlus className="h-4 w-4" />
            <span>New Folder</span>
          </Button>

          <label className="inline-flex items-center gap-2 h-9 px-3.5 rounded-lg text-xs font-semibold text-white cursor-pointer transition-opacity hover:opacity-90 whitespace-nowrap shrink-0 shadow-xs"
            style={{ backgroundColor: activeColor }}
          >
            <Upload className="h-4 w-4" />
            <span>{uploading ? 'Uploading...' : 'Upload File'}</span>
            <input
              type="file"
              onChange={handleFileUpload}
              disabled={uploading}
              className="hidden"
            />
          </label>

          <Button
            variant="ghost"
            size="sm"
            onClick={() => void loadFiles()}
            aria-label="Refresh Google Drive files"
          >
            <RefreshCw className="h-4 w-4" />
          </Button>

          <Button variant="outline" size="sm" onClick={handleGoogleDisconnect}>
            <LogOut className="h-4 w-4" />
            <span>Disconnect</span>
          </Button>
        </div>
      </div>

      {/* Breadcrumbs + Search + Filter */}
      <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl p-4 space-y-3 shadow-sm">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {breadcrumbs.map((crumb, idx) => {
            const isLast = idx === breadcrumbs.length - 1;
            return (
              <React.Fragment key={crumb.id}>
                {idx > 0 && <ChevronRight className="h-3.5 w-3.5 text-[var(--app-text-muted)]" />}
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setBreadcrumbs((prev) => prev.slice(0, idx + 1));
                  }}
                  className={`px-2 py-1 rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    isLast
                      ? 'font-semibold text-[var(--app-text-primary)] bg-[var(--app-bg-subtle)]'
                      : 'text-[var(--app-text-muted)] hover:text-[var(--app-text-primary)]'
                  }`}
                >
                  {crumb.name}
                </button>
              </React.Fragment>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-56">
            <Search className="h-4 w-4 text-[var(--app-text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search files across Google Drive..."
              className="w-full h-9 pl-9 pr-3 rounded-lg bg-[var(--app-bg-inset)] border border-[var(--app-border)] text-sm text-[var(--app-text-primary)] placeholder:text-[var(--app-text-muted)] focus-visible:outline-2 focus-visible:outline-[var(--app-accent)]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[var(--app-bg-inset)] border border-[var(--app-border)]">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'folders', label: 'Folders' },
                { id: 'pdf', label: 'PDFs' },
                { id: 'docs', label: 'Docs & Sheets' },
                { id: 'images', label: 'Images' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMimeFilter(tab.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  mimeFilter === tab.id
                    ? 'text-white font-semibold shadow-xs'
                    : 'text-[var(--app-text-muted)] hover:text-[var(--app-text-primary)]'
                }`}
                style={mimeFilter === tab.id ? { backgroundColor: activeColor } : undefined}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* File List */}
      {loading ? (
        <TableSkeleton rows={6} />
      ) : errorMessage ? (
        <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl p-8 text-center">
          <p className="text-sm font-medium text-[var(--app-text-primary)]">
            Unable to load Google Drive files
          </p>
          <p className="text-xs text-[var(--app-text-muted)] mt-1">{errorMessage}</p>
          <Button onClick={() => void loadFiles()} size="sm" className="mt-4">
            Retry
          </Button>
        </div>
      ) : files.length === 0 ? (
        <EmptyState
          title="No files found in this view"
          description={
            searchQuery
              ? 'Try another search keyword or clear your file filter.'
              : 'Create a folder or upload school documents to get started.'
          }
        />
      ) : (
        <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--app-border)] bg-[var(--app-bg-subtle)] text-xs font-medium text-[var(--app-text-muted)]">
                  <th className="py-3 px-5">Name</th>
                  <th className="py-3 px-4">Last Modified</th>
                  <th className="py-3 px-4">Size</th>
                  <th className="py-3 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--app-divider)] text-sm">
                {files.map((item) => {
                  const isFolder = item.mimeType === DRIVE_FOLDER_MIME;
                  const safeLink = isSafeDriveUrl(item.webViewLink) ? item.webViewLink : null;
                  return (
                    <tr key={item.id} className="hover:bg-[var(--app-bg-hover)]/50">
                      <td className="py-3 px-5">
                        {isFolder ? (
                          <button
                            type="button"
                            onClick={() => {
                              setSearchQuery('');
                              setBreadcrumbs((prev) => [...prev, { id: item.id, name: item.name }]);
                            }}
                            className="inline-flex items-center gap-2.5 font-medium text-[var(--app-text-primary)] hover:text-[var(--app-accent)] cursor-pointer text-left"
                          >
                            {getFileIcon(item.mimeType)}
                            <span>{item.name}</span>
                          </button>
                        ) : (
                          <div className="inline-flex items-center gap-2.5 font-medium text-[var(--app-text-primary)]">
                            {getFileIcon(item.mimeType)}
                            <span>{item.name}</span>
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs font-mono text-[var(--app-text-muted)] whitespace-nowrap">
                        {formatModifiedDate(item.modifiedTime)}
                      </td>
                      <td className="py-3 px-4 text-xs font-mono text-[var(--app-text-muted)] whitespace-nowrap">
                        {isFolder ? 'Folder' : formatFileSize(item.size)}
                      </td>
                      <td className="py-3 px-5">
                        <div className="flex items-center justify-end gap-1.5">
                          {safeLink && (
                            <a
                              href={safeLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Open in Google Drive"
                              className="h-8 px-2.5 inline-flex items-center gap-1 rounded-lg border border-[var(--app-border)] bg-[var(--app-bg-inset)] text-xs font-medium text-[var(--app-text-secondary)] hover:text-[var(--app-text-primary)] hover:bg-[var(--app-bg-hover)] whitespace-nowrap"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                              <span>Open</span>
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setRenameTarget(item);
                              setRenameDraft(item.name);
                              setRenameConfirmStep(false);
                            }}
                            title="Rename item"
                            className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-[var(--app-border)] bg-[var(--app-bg-inset)] text-[var(--app-text-secondary)] hover:text-[var(--app-text-primary)] hover:bg-[var(--app-bg-hover)] cursor-pointer"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setTrashTarget(item)}
                            title="Move to Trash"
                            className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create Folder Modal */}
      <Modal
        open={newFolderOpen}
        onClose={() => setNewFolderOpen(false)}
        title="Create Google Drive Folder"
        subtitle={`Create a new folder inside "${currentFolder.name}".`}
      >
        <form onSubmit={handleCreateFolder} className="space-y-4">
          <div>
            <label
              htmlFor="drive-folder-name"
              className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1.5"
            >
              Folder Name
            </label>
            <input
              id="drive-folder-name"
              type="text"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder="e.g. VT Kindergarten Circulars 2026"
              className="w-full h-10 px-3 rounded-lg bg-[var(--app-bg-inset)] border border-[var(--app-border)] text-sm text-[var(--app-text-primary)]"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setNewFolderOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" isLoading={creatingFolder}>
              Create Folder
            </Button>
          </div>
        </form>
      </Modal>

      {/* Rename Confirmation Modal (Explicit User Confirmation Before Mutation) */}
      <Modal
        open={Boolean(renameTarget)}
        onClose={() => {
          setRenameTarget(null);
          setRenameConfirmStep(false);
        }}
        title={renameConfirmStep ? 'Confirm Google Drive Rename' : 'Rename Google Drive Item'}
        subtitle={
          renameTarget
            ? `Current name: "${renameTarget.name}"`
            : undefined
        }
      >
        {renameTarget && !renameConfirmStep ? (
          <div className="space-y-4">
            <div>
              <label
                htmlFor="drive-rename-input"
                className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1.5"
              >
                New Name
              </label>
              <input
                id="drive-rename-input"
                type="text"
                value={renameDraft}
                onChange={(e) => setRenameDraft(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-[var(--app-bg-inset)] border border-[var(--app-border)] text-sm text-[var(--app-text-primary)]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button
                variant="ghost"
                onClick={() => {
                  setRenameTarget(null);
                  setRenameConfirmStep(false);
                }}
              >
                Cancel
              </Button>
              <Button
                onClick={() => {
                  if (!renameDraft.trim()) {
                    toast.error('Enter a valid name.');
                    return;
                  }
                  if (renameDraft.trim() === renameTarget.name) {
                    toast.info('The new name is unchanged.');
                    return;
                  }
                  setRenameConfirmStep(true);
                }}
              >
                Review Rename
              </Button>
            </div>
          </div>
        ) : renameTarget ? (
          <div className="space-y-4">
            <p className="text-sm text-[var(--app-text-secondary)]">
              Rename <strong className="text-[var(--app-text-primary)]">{renameTarget.name}</strong>{' '}
              to <strong className="text-[var(--app-text-primary)]">{renameDraft.trim()}</strong> in
              your Google Drive?
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setRenameConfirmStep(false)}>
                Cancel
              </Button>
              <Button isLoading={renaming} onClick={handleConfirmRename}>
                Confirm Rename
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>

      {/* Move to Trash Confirmation Modal (Mandatory Explicit Confirmation) */}
      <Modal
        open={Boolean(trashTarget)}
        onClose={() => setTrashTarget(null)}
        title="Move File to Google Drive Trash?"
        subtitle="This will update your Google Drive by moving the selected item to Trash."
      >
        {trashTarget && (
          <div className="space-y-4">
            <p className="text-sm text-[var(--app-text-secondary)]">
              Are you sure you want to move{' '}
              <strong className="text-[var(--app-text-primary)]">{trashTarget.name}</strong> to
              Google Drive Trash?
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setTrashTarget(null)}>
                Cancel
              </Button>
              <Button variant="danger" isLoading={trashing} onClick={handleConfirmTrash}>
                Move to Trash
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
