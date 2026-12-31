// The shapes of the data our backend sends back.

export type Role = "OWNER" | "ADMIN" | "MEMBER";
export type TaskStatus = "TODO" | "IN_PROGRESS" | "REVIEW" | "DONE";
export type TaskPriority = "LOW" | "MEDIUM" | "HIGH";

export interface User {
  id: string;
  name: string;
  username: string;
  email: string;
  bio?: string | null;
  avatar?: string | null;
  githubUrl?: string | null;
  linkedinUrl?: string | null;
  emailVerifiedAt?: string | null; // null means not confirmed yet
  emailNotifications?: boolean;
}

export interface Workspace {
  id: string;
  name: string;
  description: string | null;
  role: Role; // my role inside this workspace
}

export interface Member {
  id: string;
  role: Role;
  user: User;
}

export interface ChatMessage {
  id: string;
  workspaceId: string;
  channelId: string | null; // null is the General chat
  clientId: string;
  body: string;
  createdAt: string;
  editedAt: string | null;
  deletedAt: string | null;
  sender: { id: string; name: string; username: string; avatar?: string | null };
  attachments: Attachment[];
}

// a private message between two members
export interface DirectMessage extends Omit<ChatMessage, "channelId"> {
  recipientId: string;
}

// an extra channel, or a private group conversation
export interface Channel {
  id: string;
  name: string;
  isPrivate: boolean;
  createdBy: string;
  memberIds: string[]; // only filled for a group
  unread: number;
}

// one person in the direct messages list
export interface Conversation {
  user: { id: string; name: string; username: string; avatar?: string | null };
  unread: number;
  last: { text: string; mine: boolean; createdAt: string } | null;
}

// automatic updates of one project. "secret" is sent only when it is made.
export interface GithubWebhook {
  enabled: boolean;
  lastEventAt: string | null;
  url: string;
  isLocal: boolean;
  secret?: string;
}

export interface BoardComment {
  id: string;
  parentId: string | null; // null for the first comment of a thread
  body: string;
  x: number;
  y: number;
  elementId: string | null;
  dx: number;
  dy: number;
  createdAt: string;
  editedAt: string | null;
  resolvedAt: string | null;
  author: { id: string; name: string; username: string; avatar?: string | null };
}

export interface Attachment {
  id: string;
  fileName: string;
  mimeType: string;
  size: number;
  kind: "IMAGE" | "DOCUMENT" | "AUDIO";
}

export interface AppNotification {
  id: string;
  type: "MENTION" | "TASK_ASSIGNED";
  preview: string;
  readAt: string | null;
  createdAt: string;
  workspaceId: string;
  projectId: string | null;
  boardId: string | null; // set for a mention in a whiteboard comment
  commentId: string | null;
  channelId: string | null;
  actor: { name: string };
  workspace: { name: string };
}

export interface Invite {
  id: string;
  role: Role;
  email: string | null; // set when it was sent to one person
  maxUses: number;
  useCount: number;
  expiresAt: string;
  creator: { id: string; name: string };
}

export interface Project {
  id: string;
  title: string;
  description: string | null;
  status: "ACTIVE" | "ARCHIVED" | "COMPLETED";
  color: string | null;
  workspaceId: string;
  githubRepo: string | null;
  githubCloseIssues: boolean;
}

export interface Task {
  id: string;
  projectId: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  assigneeId: string | null;
  dueDate: string | null;
  githubUrl: string | null;
  githubNumber: number | null;
}

export interface GithubStatus {
  configured: boolean;
  connection: { login: string; includesPrivate: boolean; canWrite: boolean } | null;
}

export interface GithubItem {
  number: number;
  title: string;
  url: string;
  author: string;
  updatedAt: string;
  state: string;
}

export interface GithubCommit {
  sha: string;
  message: string;
  url: string;
  author: string;
  date: string;
}
