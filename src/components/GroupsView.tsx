import React, { useEffect, useRef, useState } from 'react';
import {
  Flag,
  ImagePlus,
  Megaphone,
  Send,
  ShieldAlert,
  Trash2,
  Users,
  Vote,
  VolumeX,
} from 'lucide-react';
import { apiRequest, fileToOptimizedDataUrl } from '../lib/api';
import {
  EventGroup,
  GroupMedia,
  GroupMember,
  GroupMessage,
  ModerationReport,
  Poll,
  PublicUserProfile,
} from '../types';
import { EventPoster, UserAvatar } from './EventPoster';

interface GroupsViewProps {
  user: PublicUserProfile;
  groups: EventGroup[];
  selectedGroupId: string | null;
  onSelectGroup: (groupId: string) => void;
  onRefreshGroups: () => Promise<void>;
}

interface GroupDetailResponse {
  group: EventGroup;
  canModerate: boolean;
  members: GroupMember[];
  messages: GroupMessage[];
  media: GroupMedia[];
  polls: Poll[];
  reports: ModerationReport[];
}

export function GroupsView({
  user,
  groups,
  selectedGroupId,
  onSelectGroup,
  onRefreshGroups,
}: GroupsViewProps) {
  const [detail, setDetail] = useState<GroupDetailResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [subTab, setSubTab] = useState<'chat' | 'polls' | 'media' | 'members' | 'moderation'>('chat');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Composer state
  const [messageText, setMessageText] = useState('');
  const [messageKind, setMessageKind] = useState<'text' | 'announcement' | 'venue_update'>('text');

  // Poll creation state
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptionsText, setPollOptionsText] = useState('Black, White, Green, Blue');

  // Media upload state
  const [mediaCaption, setMediaCaption] = useState('');
  const mediaInputRef = useRef<HTMLInputElement | null>(null);

  const activeGroupId = selectedGroupId || groups[0]?.id || null;

  async function loadGroupDetail(gid: string, silent = false) {
    if (!silent) setLoading(true);
    try {
      const data = await apiRequest<GroupDetailResponse>(`/api/groups/${gid}`);
      setDetail(data);
      setError('');
    } catch (err: any) {
      setError(err.message || 'Could not load event group.');
    } finally {
      if (!silent) setLoading(false);
    }
  }

  useEffect(() => {
    if (activeGroupId) {
      loadGroupDetail(activeGroupId);
    } else {
      setDetail(null);
    }
  }, [activeGroupId]);

  // Lightweight live poll every 6s while viewing a group
  useEffect(() => {
    if (!activeGroupId) return;
    const id = setInterval(() => {
      loadGroupDetail(activeGroupId, true);
    }, 6000);
    return () => clearInterval(id);
  }, [activeGroupId]);

  async function handleSendMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!activeGroupId || !messageText.trim()) return;
    setError('');
    try {
      await apiRequest(`/api/groups/${activeGroupId}/messages`, {
        method: 'POST',
        body: {
          content: messageText.trim(),
          kind: detail?.canModerate ? messageKind : 'text',
        },
      });
      setMessageText('');
      setMessageKind('text');
      await loadGroupDetail(activeGroupId, true);
    } catch (err: any) {
      setError(err.message || 'Failed to send message.');
    }
  }

  async function handleCreatePoll(e: React.FormEvent) {
    e.preventDefault();
    if (!activeGroupId || !pollQuestion.trim()) return;
    const options = pollOptionsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    setError('');
    try {
      await apiRequest(`/api/groups/${activeGroupId}/polls`, {
        method: 'POST',
        body: { question: pollQuestion.trim(), options },
      });
      setPollQuestion('');
      setNotice('Poll posted to the group.');
      await loadGroupDetail(activeGroupId, true);
    } catch (err: any) {
      setError(err.message || 'Could not create poll.');
    }
  }

  async function handleVote(pollId: string, optionId: string) {
    if (!activeGroupId) return;
    try {
      await apiRequest(`/api/groups/${activeGroupId}/polls/${pollId}/vote`, {
        method: 'POST',
        body: { optionId },
      });
      await loadGroupDetail(activeGroupId, true);
    } catch (err: any) {
      setError(err.message || 'Could not submit vote.');
    }
  }

  async function handleMediaUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !activeGroupId) return;
    setError('');
    try {
      const dataUrl = await fileToOptimizedDataUrl(file, 1280);
      await apiRequest(`/api/groups/${activeGroupId}/media`, {
        method: 'POST',
        body: { dataUrl, caption: mediaCaption },
      });
      setMediaCaption('');
      setNotice('Media shared with the group.');
      await loadGroupDetail(activeGroupId, true);
    } catch (err: any) {
      setError(err.message || 'Could not share media.');
    }
  }

  async function handleReportMessage(messageId: string) {
    if (!activeGroupId) return;
    try {
      await apiRequest(`/api/groups/${activeGroupId}/messages/${messageId}/report`, {
        method: 'POST',
        body: { reason: 'Reported by group member for review' },
      });
      setNotice('Message reported to group moderators.');
      await loadGroupDetail(activeGroupId, true);
    } catch (err: any) {
      setError(err.message || 'Report failed.');
    }
  }

  async function handleModeration(
    action: 'delete_message' | 'dismiss_report' | 'toggle_mute' | 'remove_member',
    payload: { messageId?: string; reportId?: string; targetUserId?: string }
  ) {
    if (!activeGroupId) return;
    try {
      await apiRequest(`/api/groups/${activeGroupId}/moderation`, {
        method: 'POST',
        body: { action, ...payload },
      });
      await loadGroupDetail(activeGroupId, true);
      await onRefreshGroups();
    } catch (err: any) {
      setError(err.message || 'Moderation action failed.');
    }
  }

  if (groups.length === 0) {
    return (
      <div className="rounded-3xl bg-[#F5F6F0] border border-[#2E3D28]/12 p-8 sm:p-10 text-center">
        <Users className="h-8 w-8 mx-auto text-[#2E3D28]/60" aria-hidden="true" />
        <h2 className="mt-3 font-display text-xl font-semibold">No Event Groups Yet</h2>
        <p className="mt-1.5 text-sm text-[#2E3D28]/75 max-w-md mx-auto">
          When you register for an event or get assigned a team role, EVENT DROP automatically adds you to its group for announcements, polls, preparation chats, and photos.
        </p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Group List Sidebar */}
      <aside className="lg:col-span-4 rounded-3xl bg-[#F5F6F0] border border-[#2E3D28]/12 p-4 space-y-2">
        <h2 className="px-2 pt-1 font-display text-lg font-semibold">My Event Groups</h2>
        <p className="px-2 pb-2 text-xs text-[#2E3D28]/65">
          Automatically synced from your registrations and assigned roles
        </p>

        <div className="space-y-1.5 max-h-[540px] overflow-y-auto">
          {groups.map((grp) => {
            const isSelected = grp.id === activeGroupId;
            return (
              <button
                key={grp.id}
                type="button"
                onClick={() => onSelectGroup(grp.id)}
                className={`w-full text-left rounded-2xl p-3 flex items-center gap-3 transition-colors border ${
                  isSelected
                    ? 'bg-[#2E3D28] text-[#E8E9DF] border-[#2E3D28]'
                    : 'bg-white border-[#2E3D28]/10 hover:bg-[#E8E9DF]/60'
                }`}
              >
                <div className="h-12 w-12 rounded-xl overflow-hidden shrink-0 bg-[#2E3D28]/10">
                  <EventPoster
                    src={grp.posterUrl}
                    title={grp.name}
                    category="Cultural"
                    className="h-full w-full"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold truncate">{grp.name}</p>
                  <p
                    className={`text-xs truncate mt-0.5 ${
                      isSelected ? 'text-[#A9B887]' : 'text-[#2E3D28]/70'
                    }`}
                  >
                    {grp.groupType === 'participants'
                      ? 'Participants Group'
                      : grp.groupType === 'organizing_team'
                        ? 'Organizing Team'
                        : grp.roleName || 'Role Team'}{' '}
                    · {grp.memberCount ?? 0} members
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </aside>

      {/* Active Group Workspace */}
      <section className="lg:col-span-8 rounded-3xl bg-[#F5F6F0] border border-[#2E3D28]/12 overflow-hidden">
        {loading && !detail ? (
          <div className="p-8 text-sm text-[#2E3D28]/70">Loading group space...</div>
        ) : !detail ? (
          <div className="p-8 text-sm text-[#2E3D28]/70">Select a group to view updates.</div>
        ) : (
          <div>
            {/* Group Header */}
            <div className="p-5 sm:p-6 bg-[#2E3D28] text-[#E8E9DF] flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="h-14 w-14 rounded-2xl overflow-hidden shrink-0">
                  <EventPoster
                    src={detail.group.posterUrl}
                    title={detail.group.name}
                    category="Cultural"
                    className="h-full w-full"
                  />
                </div>
                <div className="min-w-0">
                  <p className="text-xs text-[#A9B887]">
                    {detail.group.myGroupRole} · {detail.members.length} members
                  </p>
                  <h3 className="font-display text-lg font-bold truncate">
                    {detail.group.name}
                  </h3>
                </div>
              </div>
            </div>

            {/* Group Sub-Navigation */}
            <div className="px-4 sm:px-6 pt-3 pb-2 border-b border-[#2E3D28]/10 flex items-center gap-1.5 overflow-x-auto">
              {(
                [
                  { id: 'chat', label: 'Discussion' },
                  { id: 'polls', label: `Polls (${detail.polls.length})` },
                  { id: 'media', label: `Photos & Video (${detail.media.length})` },
                  { id: 'members', label: `Members (${detail.members.length})` },
                  ...(detail.canModerate
                    ? [
                        {
                          id: 'moderation',
                          label: `Moderation (${detail.reports.filter((r) => r.status === 'open').length})`,
                        },
                      ]
                    : []),
                ] as { id: typeof subTab; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSubTab(tab.id)}
                  className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap transition-colors ${
                    subTab === tab.id
                      ? 'bg-[#2E3D28] text-[#E8E9DF]'
                      : 'text-[#2E3D28]/75 hover:bg-[#E8E9DF]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {notice && (
              <div className="mx-5 mt-4 rounded-xl bg-[#A9B887]/35 px-3.5 py-2 text-xs text-[#2E3D28] flex justify-between">
                <span>{notice}</span>
                <button type="button" onClick={() => setNotice('')} className="underline">
                  OK
                </button>
              </div>
            )}
            {error && (
              <div className="mx-5 mt-4 rounded-xl bg-red-900/10 px-3.5 py-2 text-xs text-red-950">
                {error}
              </div>
            )}

            <div className="p-5 sm:p-6">
              {subTab === 'chat' && (
                <div className="space-y-4">
                  {/* Pinned latest poll preview in chat if exists */}
                  {detail.polls[0] && (
                    <div className="rounded-2xl bg-[#A9B887]/25 border border-[#2E3D28]/15 p-4">
                      <div className="flex items-center justify-between text-xs text-[#2E3D28]/75">
                        <span className="font-semibold inline-flex items-center gap-1.5">
                          <Vote className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Active Group Poll</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => setSubTab('polls')}
                          className="underline font-medium"
                        >
                          View all polls
                        </button>
                      </div>
                      <p className="mt-1 text-sm font-semibold">{detail.polls[0].question}</p>
                      <div className="mt-2.5 grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {detail.polls[0].options.map((opt) => {
                          const voted = opt.voteUserIds.includes(user.id);
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => handleVote(detail.polls[0].id, opt.id)}
                              className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-medium border flex items-center justify-between gap-2 ${
                                voted
                                  ? 'bg-[#2E3D28] text-[#E8E9DF] border-[#2E3D28]'
                                  : 'bg-white border-[#2E3D28]/15 hover:bg-[#E8E9DF]'
                              }`}
                            >
                              <span className="truncate">{opt.label}</span>
                              <span className="font-mono tabular-nums">{opt.voteUserIds.length}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Messages Feed */}
                  <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
                    {detail.messages.map((msg) => {
                      const isAnnouncement =
                        msg.kind === 'announcement' || msg.kind === 'venue_update';
                      return (
                        <div
                          key={msg.id}
                          className={`rounded-2xl p-3.5 border ${
                            isAnnouncement
                              ? 'bg-[#2E3D28] text-[#E8E9DF] border-[#2E3D28]'
                              : 'bg-white border-[#2E3D28]/10'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <UserAvatar
                                src={msg.authorAvatar}
                                name={msg.authorName}
                                size="sm"
                              />
                              <div className="min-w-0">
                                <p className="text-xs font-semibold truncate">
                                  {msg.authorName} ·{' '}
                                  <span
                                    className={
                                      isAnnouncement ? 'text-[#A9B887]' : 'text-[#2E3D28]/65'
                                    }
                                  >
                                    {msg.kind === 'venue_update'
                                      ? 'Venue Update'
                                      : msg.kind === 'announcement'
                                        ? 'Announcement'
                                        : msg.authorRole}
                                  </span>
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              {msg.userId !== user.id && (
                                <button
                                  type="button"
                                  onClick={() => handleReportMessage(msg.id)}
                                  title="Report message"
                                  aria-label="Report message"
                                  className={`p-1.5 rounded-lg ${
                                    isAnnouncement
                                      ? 'hover:bg-white/10 text-[#E8E9DF]/70'
                                      : 'hover:bg-[#E8E9DF] text-[#2E3D28]/60'
                                  }`}
                                >
                                  <Flag className="h-3.5 w-3.5" />
                                </button>
                              )}
                              {detail.canModerate && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleModeration('delete_message', { messageId: msg.id })
                                  }
                                  title="Delete message"
                                  aria-label="Delete message"
                                  className="p-1.5 rounded-lg hover:bg-red-900/15 text-red-700"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </div>

                          <p className="mt-2 text-sm leading-relaxed whitespace-pre-wrap">
                            {msg.content}
                          </p>
                        </div>
                      );
                    })}
                  </div>

                  {/* Message Composer */}
                  <form onSubmit={handleSendMessage} className="pt-2 space-y-2.5">
                    {detail.canModerate && (
                      <div className="flex flex-wrap gap-1.5">
                        {(
                          [
                            { id: 'text', label: 'Discussion Message' },
                            { id: 'announcement', label: 'Official Announcement' },
                            { id: 'venue_update', label: 'Venue / Location Update' },
                          ] as const
                        ).map((k) => (
                          <button
                            key={k.id}
                            type="button"
                            onClick={() => setMessageKind(k.id)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${
                              messageKind === k.id
                                ? 'bg-[#2E3D28] text-[#E8E9DF] border-[#2E3D28]'
                                : 'bg-white border-[#2E3D28]/15'
                            }`}
                          >
                            {k.id !== 'text' && (
                              <Megaphone className="h-3 w-3 inline mr-1" aria-hidden="true" />
                            )}
                            {k.label}
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={messageText}
                        onChange={(e) => setMessageText(e.target.value)}
                        placeholder={
                          messageKind === 'announcement'
                            ? 'Send an announcement to all group members...'
                            : messageKind === 'venue_update'
                              ? 'Share updated venue or meeting point...'
                              : 'Discuss preparations, timings, or questions...'
                        }
                        className="flex-1 min-h-[44px] rounded-xl bg-white border border-[#2E3D28]/15 px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#2E3D28]"
                      />
                      <button
                        type="submit"
                        className="min-h-[44px] px-4 rounded-xl bg-[#2E3D28] text-[#E8E9DF] text-sm font-medium inline-flex items-center gap-1.5"
                      >
                        <Send className="h-4 w-4" aria-hidden="true" />
                        <span>Send</span>
                      </button>
                    </div>
                  </form>
                </div>
              )}

              {subTab === 'polls' && (
                <div className="space-y-6">
                  {detail.canModerate && (
                    <form
                      onSubmit={handleCreatePoll}
                      className="rounded-2xl bg-white border border-[#2E3D28]/12 p-4 space-y-3"
                    >
                      <h4 className="font-display text-sm font-semibold">Create Group Poll</h4>
                      <input
                        type="text"
                        required
                        value={pollQuestion}
                        onChange={(e) => setPollQuestion(e.target.value)}
                        placeholder="e.g. What colour dress should we wear?"
                        className="w-full min-h-[42px] rounded-xl bg-[#F5F6F0] border border-[#2E3D28]/15 px-3 text-sm"
                      />
                      <input
                        type="text"
                        required
                        value={pollOptionsText}
                        onChange={(e) => setPollOptionsText(e.target.value)}
                        placeholder="Comma-separated options: Black, White, Green, Blue"
                        className="w-full min-h-[42px] rounded-xl bg-[#F5F6F0] border border-[#2E3D28]/15 px-3 text-sm"
                      />
                      <button
                        type="submit"
                        className="min-h-[42px] px-4 rounded-xl bg-[#2E3D28] text-[#E8E9DF] text-xs font-medium"
                      >
                        Publish Poll
                      </button>
                    </form>
                  )}

                  {detail.polls.length === 0 ? (
                    <p className="text-sm text-[#2E3D28]/70">No polls in this group yet.</p>
                  ) : (
                    <div className="space-y-4">
                      {detail.polls.map((poll) => {
                        const totalVotes = poll.options.reduce(
                          (acc, o) => acc + o.voteUserIds.length,
                          0
                        );
                        return (
                          <div
                            key={poll.id}
                            className="rounded-2xl bg-white border border-[#2E3D28]/12 p-4 space-y-3"
                          >
                            <div>
                              <p className="font-display font-semibold text-base">
                                {poll.question}
                              </p>
                              <p className="text-xs text-[#2E3D28]/65 mt-0.5 font-mono tabular-nums">
                                By {poll.authorName} · {totalVotes} total votes
                              </p>
                            </div>
                            <div className="space-y-2">
                              {poll.options.map((opt) => {
                                const count = opt.voteUserIds.length;
                                const pct =
                                  totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
                                const voted = opt.voteUserIds.includes(user.id);
                                return (
                                  <button
                                    key={opt.id}
                                    type="button"
                                    onClick={() => handleVote(poll.id, opt.id)}
                                    className={`w-full text-left rounded-xl p-3 border transition-colors ${
                                      voted
                                        ? 'border-[#2E3D28] bg-[#A9B887]/30'
                                        : 'border-[#2E3D28]/12 bg-[#F5F6F0]/60 hover:bg-[#E8E9DF]'
                                    }`}
                                  >
                                    <div className="flex items-center justify-between text-sm font-medium">
                                      <span>
                                        {opt.label}
                                        {voted ? ' (Your vote)' : ''}
                                      </span>
                                      <span className="font-mono text-xs tabular-nums">
                                        {count} ({pct}%)
                                      </span>
                                    </div>
                                    <div className="mt-1.5 h-1.5 rounded-full bg-[#2E3D28]/10 overflow-hidden">
                                      <div
                                        className="h-full bg-[#2E3D28]"
                                        style={{ width: `${pct}%` }}
                                      />
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {subTab === 'media' && (
                <div className="space-y-5">
                  <div className="rounded-2xl bg-white border border-[#2E3D28]/12 p-4 flex flex-col sm:flex-row gap-3">
                    <input
                      type="text"
                      value={mediaCaption}
                      onChange={(e) => setMediaCaption(e.target.value)}
                      placeholder="Add a photo or video caption..."
                      className="flex-1 min-h-[42px] rounded-xl bg-[#F5F6F0] border border-[#2E3D28]/15 px-3 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => mediaInputRef.current?.click()}
                      className="min-h-[42px] px-4 rounded-xl bg-[#2E3D28] text-[#E8E9DF] text-xs font-medium inline-flex items-center justify-center gap-2"
                    >
                      <ImagePlus className="h-4 w-4" aria-hidden="true" />
                      <span>Share Photo / Video</span>
                    </button>
                    <input
                      ref={mediaInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,video/mp4,video/webm"
                      onChange={handleMediaUpload}
                      className="hidden"
                    />
                  </div>

                  {detail.media.length === 0 ? (
                    <p className="text-sm text-[#2E3D28]/70">
                      No photos or videos shared in this group yet.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {detail.media.map((item) => (
                        <div
                          key={item.id}
                          className="rounded-2xl bg-white border border-[#2E3D28]/12 overflow-hidden"
                        >
                          {item.mediaType === 'video' ? (
                            <video
                              src={item.url}
                              controls
                              className="w-full aspect-[4/3] object-cover bg-black"
                            />
                          ) : (
                            <img
                              src={item.url}
                              alt={item.caption || 'Shared group media'}
                              referrerPolicy="no-referrer"
                              className="w-full aspect-[4/3] object-cover"
                            />
                          )}
                          <div className="p-3">
                            <p className="text-xs font-semibold">{item.authorName}</p>
                            {item.caption && (
                              <p className="text-xs text-[#2E3D28]/75 mt-0.5">{item.caption}</p>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {subTab === 'members' && (
                <div className="divide-y divide-[#2E3D28]/10">
                  {detail.members.map((m) => (
                    <div
                      key={m.id}
                      className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <UserAvatar src={m.avatarUrl} name={m.name} size="md" />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold truncate">
                            {m.name} {m.muted ? '(Muted)' : ''}
                          </p>
                          <p className="text-xs text-[#2E3D28]/70 truncate">
                            {m.groupRole} · {m.department} ({m.academicYear})
                            {m.assignedEventRoles.length > 0
                              ? ` · Roles: ${m.assignedEventRoles.join(', ')}`
                              : ''}
                          </p>
                        </div>
                      </div>

                      {detail.canModerate && m.userId !== user.id && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              handleModeration('toggle_mute', { targetUserId: m.userId })
                            }
                            className="min-h-[36px] px-2.5 rounded-lg bg-white border border-[#2E3D28]/15 text-xs inline-flex items-center gap-1"
                          >
                            <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{m.muted ? 'Unmute' : 'Mute'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleModeration('remove_member', { targetUserId: m.userId })
                            }
                            className="min-h-[36px] px-2.5 rounded-lg bg-white border border-red-900/20 text-xs text-red-900"
                          >
                            Remove
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {subTab === 'moderation' && detail.canModerate && (
                <div className="space-y-3">
                  <h4 className="font-display text-sm font-semibold inline-flex items-center gap-1.5">
                    <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                    <span>Reported Messages</span>
                  </h4>
                  {detail.reports.length === 0 ? (
                    <p className="text-sm text-[#2E3D28]/70">No moderation reports in this group.</p>
                  ) : (
                    detail.reports.map((rep) => (
                      <div
                        key={rep.id}
                        className="rounded-2xl bg-white border border-[#2E3D28]/12 p-4 space-y-2"
                      >
                        <div className="flex items-center justify-between text-xs text-[#2E3D28]/65">
                          <span>
                            Reported by {rep.reporterName} · Status: {rep.status}
                          </span>
                        </div>
                        <p className="text-sm font-medium">
                          {rep.messageAuthor}: &ldquo;{rep.messageContent}&rdquo;
                        </p>
                        <p className="text-xs text-[#2E3D28]/70">Reason: {rep.reason}</p>
                        {rep.status === 'open' && (
                          <div className="flex gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() =>
                                handleModeration('delete_message', { messageId: rep.messageId })
                              }
                              className="min-h-[36px] px-3 rounded-lg bg-red-900 text-white text-xs font-medium"
                            >
                              Remove Message
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleModeration('dismiss_report', { reportId: rep.id })
                              }
                              className="min-h-[36px] px-3 rounded-lg bg-[#E8E9DF] text-xs font-medium"
                            >
                              Dismiss
                            </button>
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
