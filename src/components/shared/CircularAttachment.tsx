import React, { useState } from 'react';
import { Download, ExternalLink, FileText, Image as ImageIcon } from 'lucide-react';
import { resolveAttachmentUrl } from '../../api/axios';

interface CircularAttachmentProps {
  attachmentName?: string | null;
  attachmentUrl?: string | null;
  compact?: boolean;
}

const IMAGE_EXT_REGEX = /\.(png|jpe?g|webp|gif|bmp|svg)(\?.*)?$/i;

export function isImageAttachment(
  attachmentName?: string | null,
  attachmentUrl?: string | null
): boolean {
  if (attachmentUrl && IMAGE_EXT_REGEX.test(attachmentUrl.trim())) return true;
  if (attachmentName && IMAGE_EXT_REGEX.test(attachmentName.trim())) return true;
  return false;
}

export function CircularAttachment({
  attachmentName,
  attachmentUrl,
  compact = false,
}: CircularAttachmentProps) {
  const [imgError, setImgError] = useState(false);

  if (!attachmentName && !attachmentUrl) return null;

  const href = resolveAttachmentUrl(attachmentUrl);
  const isImage = Boolean(href && !imgError && isImageAttachment(attachmentName, attachmentUrl));
  const displayName = attachmentName || 'Circular Attachment';

  return (
    <div className="space-y-2.5">
      {isImage && href && (
        <div className="rounded-xl overflow-hidden border border-[var(--app-border)] bg-[var(--app-bg-inset)]">
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="block group relative"
            title={`Open ${displayName} in new tab`}
          >
            <img
              src={href}
              alt={displayName}
              onError={() => setImgError(true)}
              className={`w-full object-contain bg-black/5 dark:bg-white/5 ${
                compact ? 'max-h-48' : 'max-h-80'
              }`}
            />
          </a>
        </div>
      )}

      {!compact && (
        <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg bg-[var(--app-bg-subtle)] border border-[var(--app-border)] text-xs">
          <span className="inline-flex items-center gap-2 font-medium text-[var(--app-text-primary)] min-w-0">
            {isImage ? (
              <ImageIcon className="h-4 w-4 text-[var(--app-accent)] shrink-0" />
            ) : (
              <FileText className="h-4 w-4 text-[var(--app-accent)] shrink-0" />
            )}
            <span className="truncate">{displayName}</span>
          </span>

          {href ? (
            <div className="inline-flex items-center gap-2 shrink-0">
              {isImage && (
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-[var(--app-border)] bg-[var(--app-bg-surface)] text-xs font-medium text-[var(--app-text-primary)] hover:bg-[var(--app-bg-hover)]"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>Open</span>
                </a>
              )}
              <a
                href={href}
                download={displayName}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-[var(--app-border)] bg-[var(--app-bg-surface)] text-xs font-medium text-[var(--app-text-primary)] hover:bg-[var(--app-bg-hover)]"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download</span>
              </a>
            </div>
          ) : (
            <span className="text-[var(--app-text-muted)]">Circular Attachment</span>
          )}
        </div>
      )}
    </div>
  );
}
