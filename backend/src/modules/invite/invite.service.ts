import { Prisma, WorkspaceRole } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { AppError, Conflict, Forbidden, NotFound } from "../../utils/app-error";
import { env } from "../../config/env";
import { sendMail } from "../../utils/mailer";
import { createCode, hashCode } from "./invite.code";
import type { CreateInviteInput } from "./invite.validation";

const DAYS_VALID = 7;

// what we show in the list of links. The hash is never sent out.
const inviteSelect = {
  id: true,
  role: true,
  email: true,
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

// An invitation sent to one email address, for someone without an account.
export const sendEmailInvite = async (
  workspaceId: string,
  createdBy: string,
  myRole: WorkspaceRole,
  email: string,
  role: "ADMIN" | "MEMBER"
) => {
  if (role === "ADMIN" && myRole !== "OWNER") {
    throw Forbidden("Only the owner can invite an admin");
  }
  const [workspace, inviter] = await Promise.all([
    prisma.workspace.findUniqueOrThrow({ where: { id: workspaceId } }),
    prisma.user.findUniqueOrThrow({ where: { id: createdBy } }),
  ]);

  // inviting again replaces the earlier invitation
  await prisma.invite.updateMany({
    where: { workspaceId, email, revokedAt: null, useCount: 0 },
    data: { revokedAt: new Date() },
  });

  const code = createCode();
  const invite = await prisma.invite.create({
    data: {
      workspaceId,
      createdBy,
      email,
      role,
      maxUses: 1,
      codeHash: hashCode(code),
      expiresAt: new Date(Date.now() + DAYS_VALID * 24 * 60 * 60 * 1000),
    },
  });

  try {
    await sendMail(
      email,
      `${inviter.name} invited you to ${workspace.name} on DevFlow`,
      `Hi,\n\n${inviter.name} invited you to join the workspace "${workspace.name}" on DevFlow.\n\nOpen this link, then log in or create an account with this email address (${email}):\n${env.APP_URL}/join/${code}\n\nThe link works for ${DAYS_VALID} days. If you did not expect this, ignore this email.`
    );
  } catch (error) {
    console.error("Could not send invitation email:", (error as Error).message);
    await prisma.invite.update({ where: { id: invite.id }, data: { revokedAt: new Date() } });
    throw new AppError("The invitation email could not be sent, please try again", 502);
  }
  return { email };
};

// An emailed invitation works only for the address it was sent to.
const checkRecipient = async (invite: { email: string | null }, userId: string) => {
  if (!invite.email) return;
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  if (user.email.toLowerCase() !== invite.email) {
    throw Forbidden("This invitation was sent to a different email address");
  }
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
  await checkRecipient(invite, userId);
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

  await checkRecipient(invite, userId);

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

  // the code only went to their inbox, so this also confirms the address
  if (invite.email) {
    await prisma.user.updateMany({
      where: { id: userId, emailVerifiedAt: null },
      data: { emailVerifiedAt: new Date() },
    });
  }

  return { workspace, alreadyMember: false };
};
