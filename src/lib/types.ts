export interface User {
  id: string;
  name: string;
  username: string;
  profilePhotoUrl: string | null;
  bio: string | null;
  isOnline: boolean;
  lastSeenAt: string | null;
  createdAt?: string;
  email?: string | null;
  phone?: string | null;
}

export interface UserSettings {
  autoDownloadWifi: boolean;
  autoDownloadMobile: boolean;
  pushEnabled: boolean;
  readReceiptsEnabled: boolean;
  lastSeenVisible: boolean;
}

export type ChatType = 'private' | 'group' | 'channel';
export type ChatRole = 'member' | 'admin' | 'owner';

export interface ChatMember {
  id: string;
  name: string;
  username: string;
  profilePhotoUrl: string | null;
  isOnline: boolean;
  lastSeenAt: string | null;
  role: ChatRole;
}

export interface ChatSummary {
  id: string;
  type: ChatType;
  title: string;
  description: string | null;
  photoUrl: string | null;
  role: ChatRole;
  muted: boolean;
  unreadCount: number;
  memberCount: number;
  members: ChatMember[];
  lastMessage: {
    id: string;
    type: MessageType;
    text: string | null;
    preview: string;
    senderId: string;
    createdAt: string | null;
    deleted: boolean;
  } | null;
  lastMessageAt: string | null;
  createdAt: string;
}

export type MessageType = 'text' | 'photo' | 'video' | 'audio' | 'file' | 'system';
export type MessageStatus = 'sent' | 'delivered' | 'read';

export interface ReplyPreview {
  id: string;
  senderId: string;
  senderName: string;
  type: MessageType;
  text: string | null;
  deleted: boolean;
}

export interface Message {
  id: string;
  chatId: string;
  senderId: string;
  sender: User;
  type: MessageType;
  text: string | null;
  mediaUrl: string | null;
  thumbnailUrl: string | null;
  downloadUrl: string | null;
  mediaPublicId?: string | null;
  mediaResourceType?: 'image' | 'video' | 'raw' | null;
  mediaFormat?: string | null;
  fileSize: number | null;
  duration: number | null;
  width: number | null;
  height: number | null;
  status: MessageStatus;
  replyToId: string | null;
  replyTo: ReplyPreview | null;
  createdAt: string;
  updatedAt: string;
  deleted: boolean;
  tempId?: string;
}

export interface Status {
  id: string;
  userId: string;
  user: User;
  type: 'text' | 'photo' | 'video';
  caption: string | null;
  backgroundColor: string | null;
  mediaUrl: string | null;
  thumbnailUrl: string | null;
  downloadUrl: string | null;
  duration: number | null;
  fileSize: number | null;
  expiresAt: string;
  createdAt: string;
  viewed: boolean;
  viewsCount: number | null;
  isMine: boolean;
}

export interface StatusGroup {
  user: User;
  statuses: Status[];
  latestAt: string;
  allViewed?: boolean;
}

export interface StatusFeed {
  mine: StatusGroup | null;
  others: StatusGroup[];
}

export interface MediaDescriptor {
  mediaUrl: string;
  thumbnailUrl: string | null;
  downloadUrl: string;
  mediaPublicId: string;
  mediaResourceType: 'image' | 'video' | 'raw';
  mediaFormat: string | null;
  deliveryType: string;
  fileSize: number | null;
  duration: number | null;
  width: number | null;
  height: number | null;
}

export interface Session {
  user: User & { settings?: UserSettings };
  accessToken: string;
  refreshToken: string;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
  refreshExpiresAt: string;
}

export interface AuthResult {
  user: User & { settings?: UserSettings };
  tokens: TokenPair;
}
