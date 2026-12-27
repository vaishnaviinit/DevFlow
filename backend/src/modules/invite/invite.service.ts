import { Prisma, WorkspaceRole } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { Conflict, Forbidden, NotFound } from "../../utils/app-error";
import { createCode, hashCode } from "./invite.code";
import type { CreateInviteInput } from "./invite.validation";

const DAYS_VALID = 7;

// what we show in the list of links. The hash is never sent out.
const inviteSelect = {
  id: true,
  role: true,
  maxUses: true,
  useCount: true,
  expiresAt: true,
  createdAt: true,
  creator: { select: { id: true, name: true } },
} satisfies Prisma.InviteSelect;

// Same message for wrong, old, cancelled and used up links,
// so a stranger cannot learn anything by guessing.
const invalidLink = () => NotFound("This invite link is not valid any more");

export const createInvite = async (
  workspaceId: string,
  createdBy: string,
  myRole: WorkspaceRole,
  input: CreateInviteInput
) => {
  if (input.role === "ADMIN" && myRole !== "OWNER") {
    throw Forbidden("Only the owner can create an admin link");
  }

  const code = createCode();
  const invite = await prisma.invite.create({
    data: {
      workspaceId,
      createdBy,
      codeHash: hashCode(code),
      role: input.role,
      maxUses: input.maxUses,
      expiresAt: new Date(Date.now() + DAYS_VALID * 24 * 60 * 60 * 1000),
    },
    select: inviteSelect,
  });

  // this is the only time the real code can be seen
  return { invite, code };
};

// links that can still be used
export const getActiveInvites = async (workspaceId: string) => {
  const invites = await prisma.invite.findMany({
    where: { workspaceId, revokedAt: null, expiresAt: { gt: new Date() } },
    select: inviteSelect,
    orderBy: { createdAt: "desc" },
  });
  return invites.filter((invite) => invite.useCount < invite.maxUses);
};

export const revokeInvite = async (workspaceId: string, inviteId: string) => {
  const result = await prisma.invite.updateMany({
    where: { id: inviteId, workspaceId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  if (result.count === 0) {
    throw NotFound("Invite not found");
  }
  return { id: inviteId };
};

// Finds the link behind a code, but only if it still works.
const findUsableInvite = async (code: string) => {
  const invite = await prisma.invite.findUnique({
    where: { codeHash: hashCode(code) },
    include: { workspace: true },
  });
  if (
    !invite ||
    invite.revokedAt ||
    invite.expiresAt < new Date() ||
    invite.workspace.deletedAt
  ) {
    throw invalidLink();
  }

  // The person who made the link must still be allowed to make it. So if an
  // admin is removed or becomes a member, their old links stop working.
  const creator = await prisma.workspaceMember.findUnique({
    where: {
      workspaceId_userId: { workspaceId: invite.workspaceId, userId: invite.createdBy },
    },
  });
  const allowed: WorkspaceRole[] =
    invite.role === "ADMIN" ? ["OWNER"] : ["OWNER", "ADMIN"];
  if (!creator || !allowed.includes(creator.role)) {
    throw invalidLink();
  }

  return invite;
};

const isMember = async (workspaceId: string, userId: string) =>
  Boolean(
    await prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId, userId } },
    })
  );

// shown on the "Join this workspace?" screen
export const previewInvite = async (code: string, userId: string) => {
  const invite = await findUsableInvite(code);
  const alreadyMember = await isMember(invite.workspaceId, userId);
  if (!alreadyMember && invite.useCount >= invite.maxUses) {
    throw invalidLink();
  }
  return {
    workspace: { id: invite.workspace.id, name: invite.workspace.name },
    role: invite.role,
    alreadyMember,
  };
};

export const acceptInvite = async (code: string, userId: string) => {
  const invite = await findUsableInvite(code);
  const workspace = { id: invite.workspace.id, name: invite.workspace.name };

  // clicking the link twice is fine and does not use up a place
  if (await isMember(invite.workspaceId, userId)) {
    return { workspace, alreadyMember: true };
  }

  try {
    await prisma.$transaction(async (tx) => {
      // Take one place. The "where" makes sure that two people clicking at the
      // same moment cannot both take the last one.
      const taken = await tx.invite.updateMany({
        where: {
          id: invite.id,
          revokedAt: null,
          useCount: { lt: prisma.invite.fields.maxUses },
        },
        data: { useCount: { increment: 1 } },
      });
      if (taken.count === 0) {
        throw invalidLink();
      }

      await tx.workspaceMember.create({
        data: { workspaceId: invite.workspaceId, userId, role: invite.role },
      });
    });
  } catch (error) {
    // P2002 = this membership already exists (double click). Nothing was saved.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw Conflict("You are already a member of this workspace");
    }
    throw error;
  }

  return { workspace, alreadyMember: false };
};
