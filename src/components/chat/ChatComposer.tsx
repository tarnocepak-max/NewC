import { useEffect, useRef, useState, type ChangeEvent, type FormEvent, type KeyboardEvent } from 'react';
import { Camera, Eye, Loader2, Paperclip, Send } from 'lucide-react';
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
  onDraftChange: (value: string) => void;
  onSelectCategory: (category: ChatMessageCategory) => void;
  onFilesSelected: (files: FileList) => void;
  onCameraCapture: (result: WatermarkCameraResult) => Promise<boolean>;
  onRemoveAttachment: (attachmentId: string) => void;
  onClearAttachmentError: () => void;
  onSubmit: () => void;
}

const MIN_TEXTAREA_HEIGHT_PX = 42;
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
  onDraftChange,
  onSelectCategory,
  onFilesSelected,
  onCameraCapture,
  onRemoveAttachment,
  onClearAttachmentError,
  onSubmit,
}: ChatComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);

  const hasContent = Boolean(draft.trim()) || draftAttachments.length > 0;
  const missingCategory = canPickCategory && !selectedCategory;
  const isBusy = isSending || isPreparingAttachments;
  const canSubmit = canSend && hasContent && !missingCategory && !isBusy;
  const reachedMax = draftAttachments.length >= MAX_ATTACHMENTS_PER_MESSAGE;

  useEffect(() => {
    setCameraOpen(false);
  }, [woId]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(MIN_TEXTAREA_HEIGHT_PX, Math.min(el.scrollHeight, MAX_TEXTAREA_HEIGHT_PX))}px`;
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

  const toolbarBtnClass =
    'h-8 sm:h-9 min-h-[32px] sm:min-h-[36px] px-2.5 shrink-0 inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface text-ink hover:border-lilac hover:bg-hover disabled:opacity-45 disabled:cursor-not-allowed text-[11px] font-bold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 whitespace-nowrap';

  return (
    <div className="bg-white border-t border-slate-200 px-3 sm:px-4 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] shrink-0">
      <div className="w-full max-w-[768px] mx-auto">
        {canSend ? (
          <div className="space-y-2">
            {(canPickCategory || canAttach) && (
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                {canPickCategory && (
                  <div className="min-w-0">
                    <ChatCategoryPicker
                      woId={woId}
                      selected={selectedCategory}
                      disabled={isSending}
                      showHint={hasContent}
                      onSelect={onSelectCategory}
                    />
                  </div>
                )}

                {canAttach && (
                  <>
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
                      className={toolbarBtnClass}
                    >
                      <Camera className="w-3.5 h-3.5 shrink-0" strokeWidth={1.9} />
                      <span>Kamera</span>
                    </button>

                    <input
                      ref={fileInputRef}
                      type="file"
                      accept={ALLOWED_ATTACHMENT_ACCEPT}
                      multiple
                      onChange={handleFileInput}
                      className="hidden"
                      aria-hidden="true"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={isBusy || reachedMax}
                      title={
                        reachedMax
                          ? `Maksimal ${MAX_ATTACHMENTS_PER_MESSAGE} foto per pesan`
                          : 'Pilih foto dari galeri atau file (JPG, PNG, WebP · maks 5 MB)'
                      }
                      aria-label="Lampiran foto dari galeri atau file"
                      data-testid="chat-attachment-toolbar-btn"
                      className={toolbarBtnClass}
                    >
                      <Paperclip className="w-3.5 h-3.5 shrink-0" strokeWidth={1.9} />
                      <span>Lampiran</span>
                    </button>
                  </>
                )}
              </div>
            )}

            {canAttach && (
              <ChatAttachmentDraftBar
                draftAttachments={draftAttachments}
                attachmentError={attachmentError}
                isPreparing={isPreparingAttachments}
                isSending={isSending}
                onRemoveAttachment={onRemoveAttachment}
                onClearAttachmentError={onClearAttachmentError}
              />
            )}

            <form onSubmit={handleSubmit} className="flex items-end gap-1.5 sm:gap-2">
              <textarea
                ref={textareaRef}
                rows={1}
                value={draft}
                onChange={(e) => onDraftChange(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={
                  canAttach && draftAttachments.length > 0 ? 'Tambah keterangan (opsional)...' : 'Tulis pesan...'
                }
                aria-label="Tulis pesan LiveChat"
                maxLength={MAX_CHAT_MESSAGE_LENGTH}
                className="flex-1 min-h-[42px] max-h-[104px] px-4 py-2.5 text-[13px] leading-[1.4] bg-[#F1F5F9] border border-[#D8E2EE] rounded-[20px] text-slate-900 placeholder:text-slate-500 resize-none overflow-y-auto focus:bg-white focus:border-[#2563EB] focus:outline-none transition-colors"
              />
              <button
                type="submit"
                disabled={!canSubmit}
                aria-label={isSending ? 'Mengirim pesan' : 'Kirim pesan'}
                className="w-[42px] h-[42px] rounded-full bg-gradient-to-br from-[#3B82F6] to-[#2563EB] hover:opacity-95 disabled:from-slate-200 disabled:to-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed text-white inline-flex items-center justify-center shrink-0 cursor-pointer transition-opacity shadow-sm"
              >
                {isSending ? (
                  <Loader2 className="w-4 h-4 animate-spin" strokeWidth={2.1} />
                ) : (
                  <Send className="w-4 h-4 -translate-x-px translate-y-px" strokeWidth={2} />
                )}
              </button>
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
            className="flex items-center gap-2.5 rounded-[12px] border border-slate-200 bg-slate-50 px-3 py-2.5 text-[12px] text-slate-700"
          >
            <Eye className="w-4 h-4 text-[#2563EB] shrink-0" strokeWidth={1.85} />
            <span>
              <strong>Mode pantau:</strong> peran Leader hanya dapat membaca percakapan dalam cakupannya dan tidak dapat mengirim pesan.
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
