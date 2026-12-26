export {
  UNKNOWN_SENDER_LABEL,
  MAX_CHAT_MESSAGE_LENGTH,
  canUserSendChatMessage,
  isWorkOrderInChatScope,
  fetchWorkOrderForChat,
  fetchSenderProfilesMap,
  type SenderProfileSummary,
} from './chatScope';

export {
  fetchMessageReadsByWoIds,
  markWoMessagesAsRead,
  subscribeChatUnreadRefresh,
  notifyChatUnreadRefresh,
  type MessageReadsFetchResult,
  type MarkWoReadResult,
} from './chatReadsClient';

export {
  fetchConversations,
  fetchUnreadChatTotal,
  sumConversationUnread,
} from './chatConversationsApi';

export {
  fetchWoChatMessages,
  fetchWoMessageReadsWithProfiles,
  type FetchWoChatMessagesResult,
} from './chatMessagesApi';

export { sendWoChatMessage } from './chatSendApi';

export {
  subscribeWoChatRealtime,
  subscribeWoTypingBroadcast,
  subscribeNotificationsRealtime,
  type ChatRealtimeStatus,
  type TypingBroadcastHandle,
} from './chatRealtime';

export {
  fetchNotifications,
  markNotificationRead,
  markAllNotificationsRead,
} from './chatNotifications';
