/**
 * Fields safe to return to the client. Using a Prisma `select` guarantees the
 * password hash (and any future secret column) can never leak, even if the
 * model grows new sensitive fields.
 */
export const publicUserSelect = {
  id: true,
  name: true,
  username: true,
  email: true,
  avatar: true,
  bio: true,
  githubUrl: true,
  linkedinUrl: true,
  isActive: true,
  emailVerifiedAt: true,
  emailNotifications: true,
  createdAt: true,
  updatedAt: true,
} as const;
