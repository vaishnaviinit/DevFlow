// Socket.IO "room" names. Every connection of one user is in that user's room.
export const userRoom = (userId: string) => `user:${userId}`;
export const workspaceRoom = (workspaceId: string) => `workspace:${workspaceId}`;
