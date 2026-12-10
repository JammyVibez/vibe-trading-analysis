import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  EyeOff,
  Globe,
  ImagePlus,
  Loader2,
  Lock,
  MessageCircle,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  Users,
  X,
} from "lucide-react";
import {
  apiRequest,
  canClientMessageMember,
  isClientStaffRole,
  uploadMediaFromDevice,
} from "../apiClient";
import { NoteVisibility, UserNoteView, UserProfile } from "../types";
import { RoleBadge } from "./RoleBadge";

interface NotesBarAndModalProps {
  currentUser: UserProfile;
  onOpenMemberProfile: (memberId: string) => void;
  onNavigateToDm?: (threadId: string) => void;
  compact?: boolean;
}

function formatExpiryRemaining(expiresAt: string): string {
  const diffMs = new Date(expiresAt).getTime() - Date.now();
  if (diffMs <= 0) return "Expiring";
  const hours = Math.floor(diffMs / 3_600_000);
  if (hours >= 1) return `${hours}h left`;
  const mins = Math.max(1, Math.floor(diffMs / 60_000));
  return `${mins}m left`;
}

function visibilityLabel(vis: NoteVisibility): string {
  switch (vis) {
    case "followers":
      return "Followers";
    case "private":
      return "Only me";
    case "everyone":
    default:
      return "Everyone";
  }
}

function VisibilityIcon({
  vis,
  className = "w-3 h-3",
}: {
  vis: NoteVisibility;
  className?: string;
}) {
  if (vis === "private") return <Lock className={className} />;
  if (vis === "followers") return <Users className={className} />;
  return <Globe className={className} />;
}

export const NotesBarAndModal: React.FC<NotesBarAndModalProps> = ({
  currentUser,
  onOpenMemberProfile,
  onNavigateToDm,
  compact = false,
}) => {
  const isStaff = isClientStaffRole(currentUser.role);
  const stripRef = useRef<HTMLDivElement | null>(null);

  const [notes, setNotes] = useState<UserNoteView[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Composer Modal state
  const [composerOpen, setComposerOpen] = useState(false);
  const [draftText, setDraftText] = useState("");
  const [draftImageUrl, setDraftImageUrl] = useState("");
  const [draftSymbol, setDraftSymbol] = useState("");
  const [draftVisibility, setDraftVisibility] = useState<NoteVisibility>("everyone");
  const [uploadingImage, setUploadingImage] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [composerError, setComposerError] = useState<string | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);

  // Selected note detail modal
  const [selectedNote, setSelectedNote] = useState<UserNoteView | null>(null);
  const [lightboxImageUrl, setLightboxImageUrl] = useState<string | null>(null);
  const [dmBusy, setDmBusy] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const fetchNotes = async () => {
    setLoadError(null);
    try {
      const res = await apiRequest<{ notes: UserNoteView[] }>("/api/notes");
      setNotes(res.notes || []);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Could not load notes.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchNotes();
    const onLive = (e: Event) => {
      const evt = (e as CustomEvent).detail as { type?: string } | undefined;
      if (evt?.type === "note:updated") {
        void fetchNotes();
      }
    };
    const onFollowChange = () => void fetchNotes();
    window.addEventListener("dpx:platform-event", onLive);
    window.addEventListener("dpx:follow-updated", onFollowChange);
    return () => {
      window.removeEventListener("dpx:platform-event", onLive);
      window.removeEventListener("dpx:follow-updated", onFollowChange);
    };
  }, []);

  const myNote = useMemo(
    () => notes.find((n) => n.userId === currentUser.id) || null,
    [notes, currentUser.id]
  );

  const otherNotes = useMemo(
    () => notes.filter((n) => n.userId !== currentUser.id),
    [notes, currentUser.id]
  );

  const myInitials = (currentUser.displayName || currentUser.email || "DP")
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  const openComposer = () => {
    setComposerError(null);
    if (myNote) {
      setDraftText(myNote.text);
      setDraftImageUrl(myNote.imageUrl || "");
      setDraftSymbol(myNote.symbolTag || "");
      setDraftVisibility(myNote.visibility);
    } else {
      setDraftText("");
      setDraftImageUrl("");
      setDraftSymbol("");
      setDraftVisibility(
        currentUser.privacySettings?.showProfilePublicly === false ? "followers" : "everyone"
      );
    }
    setComposerOpen(true);
  };

  const handleNoteImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadingImage(true);
    setComposerError(null);
    try {
      const asset = await uploadMediaFromDevice(file, "image");
      setDraftImageUrl(asset.url);
    } catch (err) {
      setComposerError(err instanceof Error ? err.message : "Could not upload note image.");
    } finally {
      setUploadingImage(false);
    }
  };

  const handleSaveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = draftText.trim();
    if (!clean && !draftImageUrl) {
      setComposerError("Write a short note or attach an image.");
      return;
    }
    setSaving(true);
    setComposerError(null);
    try {
      const res = await apiRequest<{ note: UserNoteView; notes: UserNoteView[] }>(
        "/api/notes",
        "POST",
        {
          text: clean,
          imageUrl: draftImageUrl || undefined,
          symbolTag: draftSymbol.trim() || undefined,
          visibility: draftVisibility,
        }
      );
      setNotes(res.notes || []);
      setComposerOpen(false);
    } catch (err) {
      setComposerError(err instanceof Error ? err.message : "Could not publish note.");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteNote = async (noteId: string, closeComposer = false) => {
    setDeleting(true);
    setComposerError(null);
    setDetailError(null);
    try {
      const res = await apiRequest<{ deleted: boolean; notes: UserNoteView[] }>(
        `/api/notes/${encodeURIComponent(noteId)}`,
        "DELETE"
      );
      setNotes(res.notes || []);
      if (closeComposer) setComposerOpen(false);
      if (selectedNote?.id === noteId) setSelectedNote(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not delete note.";
      if (closeComposer) setComposerError(msg);
      else setDetailError(msg);
    } finally {
      setDeleting(false);
    }
  };

  const handleMessageAuthor = async (note: UserNoteView) => {
    if (!onNavigateToDm || dmBusy) return;
    setDmBusy(true);
    setDetailError(null);
    try {
      const res = await apiRequest<{ thread: { id: string } }>("/api/dm/threads", "POST", {
        recipientId: note.userId,
        subject: `Note: ${note.text.slice(0, 40)}`,
      });
      if (res?.thread?.id) {
        setSelectedNote(null);
        onNavigateToDm(res.thread.id);
      }
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : "Could not open message.");
    } finally {
      setDmBusy(false);
    }
  };

  const scrollStrip = (dir: "left" | "right") => {
    stripRef.current?.scrollBy({ left: dir === "left" ? -240 : 240, behavior: "smooth" });
  };

  return (
    <div className="relative group/notes">
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-[#5C6472] dark:text-[#8B93A1]">
            Notes
          </span>
          <span className="text-[11px] text-[#737B89] dark:text-[#6B7280]">
            24h quick thoughts
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={openComposer}
            className="text-[11px] font-semibold text-[#0B847A] dark:text-[#17C6B8] hover:underline inline-flex items-center gap-1 cursor-pointer"
          >
            {myNote ? (
              <>
                <Pencil className="w-3 h-3" />
                Edit my note
              </>
            ) : (
              <>
                <Plus className="w-3 h-3" />
                Leave a note
              </>
            )}
          </button>
        </div>
      </div>

      {loadError && (
        <div className="mb-2 flex items-center justify-between gap-2 text-xs text-[#CF444E] dark:text-[#E05C65]">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => void fetchNotes()}
            className="inline-flex items-center gap-1 font-semibold underline cursor-pointer shrink-0"
          >
            <RefreshCw className="w-3 h-3" />
            Retry
          </button>
        </div>
      )}

      {/* Horizontal Instagram-style Notes Strip */}
      <div className="relative">
        <div
          ref={stripRef}
          className={`flex items-end gap-4 sm:gap-5 overflow-x-auto no-scrollbar ${
            compact ? "pt-7 pb-1" : "pt-8 pb-1.5"
          }`}
        >
          {/* Current User Note Slot */}
          <div className="flex flex-col items-center shrink-0 w-[86px] sm:w-[92px] relative">
            <button
              type="button"
              onClick={openComposer}
              className="group flex flex-col items-center w-full cursor-pointer focus:outline-none"
            >
              {/* Speech Bubble */}
              <div
                className={`relative mb-1.5 w-full max-w-[92px] rounded-2xl px-2 py-1.5 text-center shadow-xs border transition ${
                  myNote
                    ? "bg-white dark:bg-[#1E232D] border-[#17C6B8]/40 text-[#0D1016] dark:text-white group-hover:border-[#17C6B8]"
                    : "bg-[#F3F5F8] dark:bg-[#161A22] border-[#E3E7EE] dark:border-[#242934] text-[#5C6472] dark:text-[#9CA3AF] group-hover:border-[#17C6B8]/60"
                }`}
              >
                {myNote?.imageUrl && (
                  <img
                    src={myNote.imageUrl}
                    alt="Your note preview"
                    referrerPolicy="no-referrer"
                    className="w-full h-11 rounded-xl object-cover mb-1"
                  />
                )}
                {(myNote?.text || !myNote) && (
                  <p
                    className={`text-[11px] leading-[1.25] break-words font-medium ${
                      myNote?.imageUrl ? "line-clamp-1" : "line-clamp-2"
                    }`}
                  >
                    {myNote ? myNote.text : "Note..."}
                  </p>
                )}
                {myNote?.symbolTag && (
                  <span className="block text-[9px] font-mono font-bold text-[#0B847A] dark:text-[#17C6B8] mt-0.5 truncate">
                    ${myNote.symbolTag}
                  </span>
                )}
                {/* Bubble tail */}
                <span
                  className={`absolute -bottom-1 left-4 w-2 h-2 rounded-full border ${
                    myNote
                      ? "bg-white dark:bg-[#1E232D] border-[#17C6B8]/40"
                      : "bg-[#F3F5F8] dark:bg-[#161A22] border-[#E3E7EE] dark:border-[#242934]"
                  }`}
                />
              </div>

              {/* Circular Avatar */}
              <div className="relative">
                <div
                  className={`p-[2px] rounded-full transition ${
                    myNote
                      ? "bg-gradient-to-tr from-[#17C6B8] to-[#2AABEE]"
                      : "bg-[#E3E7EE] dark:bg-[#242934]"
                  }`}
                >
                  {currentUser.avatarUrl ? (
                    <img
                      src={currentUser.avatarUrl}
                      alt={currentUser.displayName}
                      referrerPolicy="no-referrer"
                      className={`${
                        compact ? "w-13 h-13" : "w-14 h-14 sm:w-15 sm:h-15"
                      } rounded-full object-cover border-2 border-white dark:border-[#0B0D12]`}
                    />
                  ) : (
                    <div
                      className={`${
                        compact ? "w-13 h-13" : "w-14 h-14 sm:w-15 sm:h-15"
                      } rounded-full border-2 border-white dark:border-[#0B0D12] flex items-center justify-center text-sm font-bold text-black`}
                      style={{ backgroundColor: currentUser.avatarColor || "#17C6B8" }}
                    >
                      {myInitials}
                    </div>
                  )}
                </div>
                <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-[#17C6B8] text-black border-2 border-white dark:border-[#0B0D12] flex items-center justify-center shadow-xs">
                  {myNote ? <Pencil className="w-2.5 h-2.5" /> : <Plus className="w-3 h-3" />}
                </span>
              </div>

              <span className="mt-1.5 text-[11px] font-medium text-[#5C6472] dark:text-[#9CA3AF] truncate max-w-full flex items-center gap-1">
                {myNote && <VisibilityIcon vis={myNote.visibility} className="w-2.5 h-2.5 shrink-0" />}
                <span>Your note</span>
              </span>
            </button>
          </div>

          {/* Loading Skeletons */}
          {loading && otherNotes.length === 0 && (
            <>
              {[0, 1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="flex flex-col items-center shrink-0 w-[86px] animate-pulse"
                >
                  <div className="h-8 w-20 rounded-2xl bg-[#EAECEF] dark:bg-[#1B1F28] mb-2" />
                  <div className="w-14 h-14 rounded-full bg-[#EAECEF] dark:bg-[#1B1F28]" />
                  <div className="h-2.5 w-14 rounded bg-[#EAECEF] dark:bg-[#1B1F28] mt-2" />
                </div>
              ))}
            </>
          )}

          {/* Other Members' Active Notes */}
          {otherNotes.map((note) => {
            const labelName = note.userRole === "ceo" ? "CEO" : note.userName.split(" ")[0];
            return (
              <div
                key={note.id}
                className="flex flex-col items-center shrink-0 w-[86px] sm:w-[92px]"
              >
                <button
                  type="button"
                  onClick={() => {
                    setDetailError(null);
                    setSelectedNote(note);
                  }}
                  className="group flex flex-col items-center w-full cursor-pointer focus:outline-none"
                >
                  {/* Floating Thought Bubble */}
                  <div className="relative mb-1.5 w-full max-w-[92px] rounded-2xl px-2 py-1.5 text-center bg-white dark:bg-[#1B2029] border border-[#E3E7EE] dark:border-[#2A303D] group-hover:border-[#17C6B8]/70 shadow-xs transition">
                    {note.imageUrl && (
                      <img
                        src={note.imageUrl}
                        alt={note.text || `${note.userName}'s note`}
                        referrerPolicy="no-referrer"
                        className="w-full h-11 rounded-xl object-cover mb-1"
                      />
                    )}
                    {note.text && (
                      <p
                        className={`text-[11px] leading-[1.25] text-[#0D1016] dark:text-[#F3F4F6] break-words font-medium ${
                          note.imageUrl ? "line-clamp-1" : "line-clamp-2"
                        }`}
                      >
                        {note.text}
                      </p>
                    )}
                    {note.symbolTag && (
                      <span className="block text-[9px] font-mono font-bold text-[#0B847A] dark:text-[#17C6B8] mt-0.5 truncate">
                        ${note.symbolTag}
                      </span>
                    )}
                    <span className="absolute -bottom-1 left-4 w-2 h-2 rounded-full bg-white dark:bg-[#1B2029] border border-[#E3E7EE] dark:border-[#2A303D]" />
                  </div>

                  {/* Avatar */}
                  <div className="p-[2px] rounded-full bg-gradient-to-tr from-[#17C6B8]/70 to-[#2AABEE]/70 group-hover:from-[#17C6B8] group-hover:to-[#D6A63D] transition">
                    {note.avatarUrl ? (
                      <img
                        src={note.avatarUrl}
                        alt={note.userName}
                        referrerPolicy="no-referrer"
                        className={`${
                          compact ? "w-13 h-13" : "w-14 h-14 sm:w-15 sm:h-15"
                        } rounded-full object-cover border-2 border-white dark:border-[#0B0D12]`}
                      />
                    ) : (
                      <div
                        className={`${
                          compact ? "w-13 h-13" : "w-14 h-14 sm:w-15 sm:h-15"
                        } rounded-full border-2 border-white dark:border-[#0B0D12] flex items-center justify-center text-sm font-bold text-black`}
                        style={{ backgroundColor: note.avatarColor || "#17C6B8" }}
                      >
                        {note.userName.slice(0, 1).toUpperCase()}
                      </div>
                    )}
                  </div>

                  <span className="mt-1.5 text-[11px] font-medium text-[#0D1016] dark:text-[#E5E7EB] truncate max-w-full flex items-center gap-1">
                    {note.visibility !== "everyone" && (
                      <VisibilityIcon vis={note.visibility} className="w-2.5 h-2.5 text-[#17C6B8] shrink-0" />
                    )}
                    <span className="truncate">{labelName}</span>
                  </span>
                </button>
              </div>
            );
          })}

          {!loading && otherNotes.length === 0 && !myNote && (
            <div className="flex items-center text-xs text-[#737B89] dark:text-[#8B93A1] pl-1 pb-4">
              Share a quick market note for the next 24 hours.
            </div>
          )}
        </div>

        {/* Desktop horizontal scroll buttons */}
        {otherNotes.length > 4 && (
          <>
            <button
              type="button"
              onClick={() => scrollStrip("left")}
              aria-label="Scroll notes left"
              className="hidden md:group-hover/notes:flex absolute left-0 bottom-5 w-7 h-7 rounded-full bg-white/95 dark:bg-[#171B23]/95 border border-[#E3E7EE] dark:border-[#2A303D] shadow-md items-center justify-center text-[#0D1016] dark:text-white cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => scrollStrip("right")}
              aria-label="Scroll notes right"
              className="hidden md:group-hover/notes:flex absolute right-0 bottom-5 w-7 h-7 rounded-full bg-white/95 dark:bg-[#171B23]/95 border border-[#E3E7EE] dark:border-[#2A303D] shadow-md items-center justify-center text-[#0D1016] dark:text-white cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </>
        )}
      </div>

      {/* Note Composer Modal */}
      {composerOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setComposerOpen(false)}
        >
          <form
            onSubmit={handleSaveNote}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl bg-white dark:bg-[#11151E] border border-[#E3E7EE] dark:border-[#242B38] p-5 sm:p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                {currentUser.avatarUrl ? (
                  <img
                    src={currentUser.avatarUrl}
                    alt={currentUser.displayName}
                    referrerPolicy="no-referrer"
                    className="w-9 h-9 rounded-full object-cover"
                  />
                ) : (
                  <div
                    className="w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold text-black"
                    style={{ backgroundColor: currentUser.avatarColor || "#17C6B8" }}
                  >
                    {myInitials}
                  </div>
                )}
                <div>
                  <h3 className="text-sm font-display font-bold text-[#0D1016] dark:text-white">
                    {myNote ? "Update Your Note" : "Share a 24h Note"}
                  </h3>
                  <p className="text-[11px] text-[#5C6472] dark:text-[#8B93A1]">
                    Visible above Community for 24 hours
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                className="p-1.5 rounded-xl text-[#5C6472] dark:text-[#8B93A1] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                aria-label="Close note composer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <textarea
                rows={3}
                maxLength={140}
                autoFocus
                value={draftText}
                onChange={(e) => setDraftText(e.target.value)}
                placeholder="Share a quick thought (e.g., Watching XAUUSD NY open sweep...)"
                className="w-full resize-none rounded-2xl border border-[#E3E7EE] dark:border-[#262E3D] bg-[#F7F9FB] dark:bg-[#0B0E14] p-3.5 text-sm text-[#0D1016] dark:text-white placeholder:text-[#737B89] focus:outline-none focus:border-[#17C6B8]"
              />
              <div className="flex items-center justify-between mt-1.5 px-1 text-[11px] text-[#5C6472] dark:text-[#8B93A1]">
                <span>Short note with optional image · expires in 24h</span>
                <span className="font-mono tabular-nums">{draftText.length}/140</span>
              </div>
            </div>

            {/* Optional Image Attachment */}
            <div>
              <input
                ref={imageInputRef}
                type="file"
                accept="image/*"
                onChange={(e) => void handleNoteImagePick(e)}
                className="hidden"
              />
              {draftImageUrl ? (
                <div className="relative rounded-2xl overflow-hidden border border-[#E3E7EE] dark:border-[#262E3D] bg-black">
                  <img
                    src={draftImageUrl}
                    alt="Attached note image"
                    referrerPolicy="no-referrer"
                    className="w-full max-h-48 object-cover"
                  />
                  <div className="absolute top-2 right-2 flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={uploadingImage}
                      onClick={() => imageInputRef.current?.click()}
                      className="px-2.5 py-1 rounded-lg bg-black/75 text-white text-[11px] font-semibold hover:bg-black cursor-pointer"
                    >
                      {uploadingImage ? "Uploading..." : "Replace"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setDraftImageUrl("")}
                      aria-label="Remove image"
                      className="w-7 h-7 rounded-lg bg-black/75 text-white flex items-center justify-center hover:bg-black cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={uploadingImage}
                  onClick={() => imageInputRef.current?.click()}
                  className="w-full min-h-[42px] rounded-xl border border-dashed border-[#CBD3DF] dark:border-[#2D3648] bg-[#F7F9FB] dark:bg-[#0B0E14] hover:border-[#17C6B8] text-xs font-semibold text-[#5C6472] dark:text-[#9CA3AF] hover:text-[#0B847A] dark:hover:text-[#17C6B8] inline-flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-50"
                >
                  {uploadingImage ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[#17C6B8]" />
                  ) : (
                    <ImagePlus className="w-4 h-4 text-[#17C6B8]" />
                  )}
                  <span>{uploadingImage ? "Uploading image..." : "Add Photo or Chart"}</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#5C6472] dark:text-[#8B93A1] mb-1">
                  Pair / Symbol Tag (optional)
                </label>
                <input
                  type="text"
                  maxLength={18}
                  value={draftSymbol}
                  onChange={(e) => setDraftSymbol(e.target.value.toUpperCase())}
                  placeholder="BTCUSDT"
                  className="w-full min-h-[38px] rounded-xl border border-[#E3E7EE] dark:border-[#262E3D] bg-[#F7F9FB] dark:bg-[#0B0E14] px-3 text-xs font-mono text-[#0D1016] dark:text-white focus:outline-none focus:border-[#17C6B8]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#5C6472] dark:text-[#8B93A1] mb-1">
                  Who can see this note
                </label>
                <select
                  value={draftVisibility}
                  onChange={(e) => setDraftVisibility(e.target.value as NoteVisibility)}
                  className="w-full min-h-[38px] rounded-xl border border-[#E3E7EE] dark:border-[#262E3D] bg-[#F7F9FB] dark:bg-[#0B0E14] px-3 text-xs text-[#0D1016] dark:text-white focus:outline-none focus:border-[#17C6B8]"
                >
                  <option value="everyone">Everyone in DPX</option>
                  <option value="followers">Followers &amp; Following</option>
                  <option value="private">Only me (Private)</option>
                </select>
              </div>
            </div>

            {currentUser.privacySettings?.showProfilePublicly === false &&
              draftVisibility === "everyone" && (
                <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 px-3 py-2 text-[11px] text-amber-700 dark:text-amber-300 flex items-start gap-2">
                  <EyeOff className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>
                    Your profile privacy is set to private, so notes shared with Everyone will only be shown to accounts you follow.
                  </span>
                </div>
              )}

            {composerError && (
              <div className="rounded-xl border border-[#E05C65]/40 bg-[#E05C65]/10 px-3 py-2 text-xs text-[#CF444E] dark:text-[#E05C65]">
                {composerError}
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-1">
              {myNote ? (
                <button
                  type="button"
                  disabled={deleting || saving}
                  onClick={() => void handleDeleteNote(myNote.id, true)}
                  className="min-h-[40px] px-3.5 rounded-xl border border-rose-500/35 text-rose-500 hover:bg-rose-500/10 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {deleting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="w-3.5 h-3.5" />
                  )}
                  Delete Note
                </button>
              ) : (
                <div />
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setComposerOpen(false)}
                  className="min-h-[40px] px-4 rounded-xl border border-[#E3E7EE] dark:border-[#262E3D] text-xs font-semibold text-[#5C6472] dark:text-[#9CA3AF] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || deleting || uploadingImage || (!draftText.trim() && !draftImageUrl)}
                  className="min-h-[40px] px-5 rounded-xl bg-[#17C6B8] hover:opacity-90 disabled:opacity-50 text-black text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {myNote ? "Update Note" : "Share Note"}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Member Note Detail Modal */}
      {selectedNote && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setSelectedNote(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-white dark:bg-[#11151E] border border-[#E3E7EE] dark:border-[#242B38] p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <button
                type="button"
                onClick={() => {
                  const uid = selectedNote.userId;
                  setSelectedNote(null);
                  onOpenMemberProfile(uid);
                }}
                className="flex items-center gap-3 min-w-0 text-left cursor-pointer group"
              >
                {selectedNote.avatarUrl ? (
                  <img
                    src={selectedNote.avatarUrl}
                    alt={selectedNote.userName}
                    referrerPolicy="no-referrer"
                    className="w-11 h-11 rounded-full object-cover shrink-0"
                  />
                ) : (
                  <div
                    className="w-11 h-11 rounded-full flex items-center justify-center text-sm font-bold text-black shrink-0"
                    style={{ backgroundColor: selectedNote.avatarColor || "#17C6B8" }}
                  >
                    {selectedNote.userName.slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-sm font-bold text-[#0D1016] dark:text-white group-hover:text-[#17C6B8] truncate">
                      {selectedNote.userRole === "ceo" ? "CEO" : selectedNote.userName}
                    </span>
                    <RoleBadge role={selectedNote.userRole} />
                  </div>
                  <div className="text-[11px] text-[#5C6472] dark:text-[#8B93A1] truncate">
                    @{selectedNote.userHandle}
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setSelectedNote(null)}
                className="p-1.5 rounded-xl text-[#5C6472] dark:text-[#8B93A1] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                aria-label="Close note"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-2xl bg-[#F4F7FA] dark:bg-[#191F2B] border border-[#E3E7EE] dark:border-[#283142] p-4 space-y-2.5">
              {selectedNote.imageUrl && (
                <button
                  type="button"
                  onClick={() => setLightboxImageUrl(selectedNote.imageUrl!)}
                  className="w-full rounded-xl overflow-hidden bg-black cursor-pointer block"
                >
                  <img
                    src={selectedNote.imageUrl}
                    alt={selectedNote.text || "Note media"}
                    referrerPolicy="no-referrer"
                    className="w-full max-h-64 object-cover"
                  />
                </button>
              )}
              {selectedNote.text && (
                <p className="text-sm sm:text-base font-medium text-[#0D1016] dark:text-white leading-relaxed break-words">
                  {selectedNote.text}
                </p>
              )}
              {selectedNote.symbolTag && (
                <span className="inline-block px-2 py-0.5 rounded-md bg-[#17C6B8]/15 text-[#0B847A] dark:text-[#17C6B8] text-[11px] font-mono font-bold">
                  ${selectedNote.symbolTag}
                </span>
              )}
            </div>

            <div className="flex items-center justify-between text-[11px] text-[#5C6472] dark:text-[#8B93A1]">
              <span className="inline-flex items-center gap-1">
                <VisibilityIcon vis={selectedNote.visibility} className="w-3 h-3 text-[#17C6B8]" />
                {visibilityLabel(selectedNote.visibility)}
              </span>
              <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                <Clock className="w-3 h-3" />
                {formatExpiryRemaining(selectedNote.expiresAt)}
              </span>
            </div>

            {detailError && (
              <div className="text-xs text-[#CF444E] dark:text-[#E05C65]">{detailError}</div>
            )}

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  const uid = selectedNote.userId;
                  setSelectedNote(null);
                  onOpenMemberProfile(uid);
                }}
                className="flex-1 min-h-[40px] rounded-xl bg-[#17C6B8] hover:opacity-90 text-black text-xs font-bold cursor-pointer"
              >
                View Profile
              </button>

              {onNavigateToDm &&
                selectedNote.userId !== currentUser.id &&
                canClientMessageMember(currentUser.role, selectedNote.userRole) && (
                  <button
                    type="button"
                    disabled={dmBusy}
                    onClick={() => void handleMessageAuthor(selectedNote)}
                    className="flex-1 min-h-[40px] rounded-xl border border-[#E3E7EE] dark:border-[#262E3D] text-xs font-bold text-[#0D1016] dark:text-white inline-flex items-center justify-center gap-1.5 hover:border-[#17C6B8] cursor-pointer"
                  >
                    {dmBusy ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <MessageCircle className="w-3.5 h-3.5" />
                    )}
                    Message
                  </button>
                )}

              {(isStaff || selectedNote.userId === currentUser.id) && (
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => void handleDeleteNote(selectedNote.id, false)}
                  title="Delete note"
                  className="min-h-[40px] px-3 rounded-xl border border-rose-500/35 text-rose-500 hover:bg-rose-500/10 inline-flex items-center justify-center cursor-pointer"
                >
                  {deleting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="w-4 h-4" />
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
      {/* Full-Screen Note Image Lightbox */}
      {lightboxImageUrl && (
        <div
          className="fixed inset-0 z-[60] bg-black/90 flex items-center justify-center p-4"
          onClick={() => setLightboxImageUrl(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxImageUrl(null)}
            aria-label="Close note image"
            className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/15 text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={lightboxImageUrl}
            alt="Full note image"
            referrerPolicy="no-referrer"
            className="max-w-full max-h-[88dvh] rounded-2xl object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
};
