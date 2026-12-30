import { useEffect, useRef, useState, type ChangeEvent, type FormEvent, type KeyboardEvent } from 'react';
import { Camera, Eye, Image as ImageIcon, Loader2, Paperclip, Send } from 'lucide-react';
import {
  ALLOWED_ATTACHMENT_ACCEPT,
  MAX_ATTACHMENTS_PER_MESSAGE,
} from '../../lib/chatAttachments';
import type { ChatMessageCategory } from '../../lib/chatCategories';
import { MAX_CHAT_MESSAGE_LENGTH } from '../../lib/chatOps';
import type { DraftChatAttachment } from '../../types/app';
import type { WatermarkCameraResult } from '../installer/WatermarkCameraModal';
import { ChatAttachmentDraftBar } from './ChatAttachmentDraftBar';
import { ChatCameraModal } from './ChatCameraModal';
import { ChatCategoryPicker } from './ChatCategoryPicker';
import type { LiveChatTheme } from './LiveChatThemeContext';

interface ChatComposerProps {
  woId: string;
  woLabel: string;
  installerName: string;
  draft: string;
  canSend: boolean;
  canAttach: boolean;
  canPickCategory: boolean;
  selectedCategory: ChatMessageCategory | '';
  draftAttachments: DraftChatAttachment[];
  attachmentError: string | null;
  isPreparingAttachments?: boolean;
  isSending: boolean;
  theme?: LiveChatTheme;
  onDraftChange: (value: string) => void;
  onSelectCategory: (category: ChatMessageCategory) => void;
  onFilesSelected: (files: FileList) => void;
  onCameraCapture: (result: WatermarkCameraResult) => Promise<boolean>;
  onRemoveAttachment: (attachmentId: string) => void;
  onClearAttachmentError: () => void;
  onSubmit: () => void;
}

const MIN_TEXTAREA_HEIGHT_PX = 44;
// Maksimal sekitar 4 baris (line-height ~20px * 4 + padding vertikal 20px = ~100px)
const MAX_TEXTAREA_HEIGHT_PX = 104;

export function ChatComposer({
  woId,
  woLabel,
  installerName,
  draft,
  canSend,
  canAttach,
  canPickCategory,
  selectedCategory,
  draftAttachments,
  attachmentError,
  isPreparingAttachments = false,
  isSending,
  theme = 'light',
  onDraftChange,
  onSelectCategory,
  onFilesSelected,
  onCameraCapture,
  onRemoveAttachment,
  onClearAttachmentError,
  onSubmit,
}: ChatComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);

  const isDark = theme === 'dark';
  const hasContent = Boolean(draft.trim()) || draftAttachments.length > 0;
  const missingCategory = canPickCategory && !selectedCategory;
  const isBusy = isSending || isPreparingAttachments;
  const canSubmit = canSend && hasContent && !missingCategory && !isBusy;
  const showSendButton = hasContent || isSending;
  const reachedMax = draftAttachments.length >= MAX_ATTACHMENTS_PER_MESSAGE;

  useEffect(() => {
    setCameraOpen(false);
  }, [woId]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(
      MIN_TEXTAREA_HEIGHT_PX,
      Math.min(el.scrollHeight, MAX_TEXTAREA_HEIGHT_PX),
    )}px`;
  }, [draft, woId]);

  const handleFileInput = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) onFilesSelected(e.target.files);
    e.target.value = '';
  };

  const handleCameraCaptured = async (result: WatermarkCameraResult) => {
    setCameraOpen(false);
    await onCameraCapture(result);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (canSubmit) onSubmit();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (canSubmit) onSubmit();
    }
  };

  return (
    <div className="relative z-20 px-2.5 sm:px-4 pt-1.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] shrink-0">
      <div className="w-full max-w-[768px] mx-auto">
        {canSend ? (
          <div className="space-y-2">
            {canPickCategory && (
              <div className="flex flex-wrap items-center gap-2 min-w-0 px-1">
                <ChatCategoryPicker
                  woId={woId}
                  selected={selectedCategory}
                  disabled={isSending}
                  showHint={hasContent}
                  theme={theme}
                  onSelect={onSelectCategory}
                />
              </div>
            )}

            {canAttach && (
              <ChatAttachmentDraftBar
                draftAttachments={draftAttachments}
                attachmentError={attachmentError}
                isPreparing={isPreparingAttachments}
                isSending={isSending}
                theme={theme}
                onRemoveAttachment={onRemoveAttachment}
                onClearAttachmentError={onClearAttachmentError}
              />
            )}

            {/* Input tersembunyi untuk Galeri & Lampiran */}
            {canAttach && (
              <>
                <input
                  ref={galleryInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={handleFileInput}
                  className="hidden"
                  aria-hidden="true"
                />
                <input
                  ref={fileInputRef}
                  type="file"
                  accept={ALLOWED_ATTACHMENT_ACCEPT}
                  multiple
                  onChange={handleFileInput}
                  className="hidden"
                  aria-hidden="true"
                />
              </>
            )}

            {/* Kapsul Melayang */}
            <form
              onSubmit={handleSubmit}
              style={{
                backgroundColor: 'var(--lc-composer-bg)',
                boxShadow: 'var(--lc-composer-shadow)',
              }}
              className="flex items-end gap-1 rounded-[28px] p-1.5 transition-colors duration-200"
            >
              {/* Kiri: Tombol Kamera Bulat 44px (#8A0CFF) */}
              {canAttach && (
                <button
                  type="button"
                  onClick={() => setCameraOpen(true)}
                  disabled={isBusy || reachedMax}
                  title={
                    reachedMax
                      ? `Maksimal ${MAX_ATTACHMENTS_PER_MESSAGE} foto per pesan`
                      : 'Ambil foto kamera (cap GPS & waktu)'
                  }
                  aria-label="Ambil foto dari kamera"
                  data-testid="chat-camera-toolbar-btn"
                  className={`w-[44px] h-[44px] min-w-[44px] min-h-[44px] rounded-full ${isDark ? 'bg-[#8A0CFF] hover:bg-[#7707E0]' : 'bg-primary hover:bg-primary-hover'} active:scale-95 disabled:opacity-45 disabled:cursor-not-allowed text-white inline-flex items-center justify-center shrink-0 cursor-pointer transition-[transform,background-color,opacity] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80`}
                >
                  <Camera className="w-5 h-5" strokeWidth={2} />
                </button>
              )}

              {/* Tengah: Area Teks (membesar otomatis hingga 4 baris) */}
              <textarea
                ref={textareaRef}
                rows={1}
                value={draft}
                onChange={(e) => onDraftChange(e.target.value)}
                onKeyDown={handleKeyDown}
                readOnly={isSending}
                placeholder={
                  canAttach && draftAttachments.length > 0
                    ? 'Tambah keterangan...'
                    : 'Tulis pesan...'
                }
                aria-label="Tulis pesan LiveChat"
                maxLength={MAX_CHAT_MESSAGE_LENGTH}
                style={{ color: 'var(--lc-composer-fg)' }}
                className={`flex-1 min-w-0 min-h-[44px] max-h-[104px] bg-transparent border-0 py-[11px] ${
                  canAttach ? 'pl-2.5 pr-1' : 'pl-4 pr-1'
                } text-[14px] leading-[1.4] resize-none overflow-y-auto lc-scroll-area focus:outline-none ${
                  isDark
                    ? 'placeholder:text-[#F2E8FF]/75'
                    : 'placeholder:text-[#1A0A26]/70'
                }`}
              />

              {/* Kanan: Galeri (saat kosong) + Lampiran (selalu) + Kirim (saat ada isi/mengirim) */}
              <div className="flex items-center gap-0.5 shrink-0">
                {canAttach && !showSendButton && (
                  <button
                    type="button"
                    onClick={() => galleryInputRef.current?.click()}
                    disabled={isBusy || reachedMax}
                    title={
                      reachedMax
                        ? `Maksimal ${MAX_ATTACHMENTS_PER_MESSAGE} foto per pesan`
                        : 'Pilih foto dari galeri'
                    }
                    aria-label="Pilih foto dari galeri"
                    data-testid="chat-gallery-btn"
                    style={{ color: 'var(--lc-composer-action-fg)' }}
                    className={`w-[44px] h-[44px] min-w-[44px] min-h-[44px] rounded-full inline-flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/75 ${
                      isDark ? 'hover:bg-white/15' : 'hover:bg-white/35'
                    }`}
                  >
                    <ImageIcon className="w-5 h-5" strokeWidth={2} />
                  </button>
                )}

                {canAttach && (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isBusy || reachedMax}
                    title={
                      reachedMax
                        ? `Maksimal ${MAX_ATTACHMENTS_PER_MESSAGE} foto per pesan`
                        : 'Lampirkan file foto (JPG, PNG, WebP · maks 5 MB)'
                    }
                    aria-label="Lampiran foto atau file"
                    data-testid="chat-attachment-toolbar-btn"
                    style={{ color: 'var(--lc-composer-action-fg)' }}
                    className={`w-[44px] h-[44px] min-w-[44px] min-h-[44px] rounded-full inline-flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/75 ${
                      isDark ? 'hover:bg-white/15' : 'hover:bg-white/35'
                    }`}
                  >
                    <Paperclip className="w-5 h-5" strokeWidth={2} />
                  </button>
                )}

                {showSendButton && (
                  <button
                    type="submit"
                    disabled={!canSubmit}
                    aria-label={isSending ? 'Mengirim pesan' : 'Kirim pesan'}
                    data-testid="chat-send-btn"
                    className={`w-[44px] h-[44px] min-w-[44px] min-h-[44px] rounded-full ${isDark ? 'bg-[#8A0CFF] hover:bg-[#7707E0]' : 'bg-primary hover:bg-primary-hover'} active:scale-95 disabled:opacity-60 disabled:cursor-not-allowed text-white inline-flex items-center justify-center shrink-0 cursor-pointer transition-[transform,background-color,opacity] shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80`}
                  >
                    {isSending ? (
                      <Loader2 className="w-5 h-5 animate-spin" strokeWidth={2.2} />
                    ) : (
                      <Send className="w-5 h-5 -translate-x-px translate-y-px" strokeWidth={2} />
                    )}
                  </button>
                )}
              </div>
            </form>

            {canAttach && (
              <ChatCameraModal
                open={cameraOpen}
                woLabel={woLabel}
                installerName={installerName}
                onCapture={(res) => void handleCameraCaptured(res)}
                onClose={() => setCameraOpen(false)}
              />
            )}
          </div>
        ) : (
          <div
            role="note"
            aria-label="Mode pantau baca saja"
            style={{
              backgroundColor: 'var(--lc-state-bg)',
              borderColor: 'var(--lc-state-border)',
              color: 'var(--lc-state-fg)',
            }}
            className="flex items-center gap-2.5 rounded-[20px] border px-3.5 py-2.5 text-[12px] backdrop-blur-xs shadow-xs"
          >
            <Eye
              className="w-4 h-4 shrink-0"
              style={{ color: isDark ? '#C9A0FF' : 'var(--color-primary)' }}
              strokeWidth={2}
            />
            <span>
              <strong>Mode pantau:</strong> peran Leader hanya dapat membaca percakapan dalam cakupannya dan tidak dapat mengirim pesan.
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
