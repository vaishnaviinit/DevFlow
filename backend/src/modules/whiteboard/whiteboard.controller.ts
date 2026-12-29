import { Response } from "express";
import * as boardService from "./whiteboard.service";
import { asyncHandler } from "../../utils/async-handler";
import { sendSuccess } from "../../utils/response";
import { WorkspaceRequest } from "../../middleware/authorize.middleware";

const boardId = (req: WorkspaceRequest) => (req.params as Record<string, string>).boardId;

export const list = asyncHandler(async (req: WorkspaceRequest, res: Response) => {
  sendSuccess(res, { boards: await boardService.listBoards(req.workspace!.id) });
});

export const create = asyncHandler(async (req: WorkspaceRequest, res: Response) => {
  const board = await boardService.createBoard(req.workspace!.id, req.user!.id, req.body.title);
  sendSuccess(res, { board }, 201);
});

export const rename = asyncHandler(async (req: WorkspaceRequest, res: Response) => {
  const board = await boardService.renameBoard(
    req.workspace!.id,
    boardId(req),
    req.body.title,
    req.user!.id,
    req.membership!.role
  );
  sendSuccess(res, { board });
});

export const remove = asyncHandler(async (req: WorkspaceRequest, res: Response) => {
  const result = await boardService.deleteBoard(
    req.workspace!.id,
    boardId(req),
    req.user!.id,
    req.membership!.role
  );
  sendSuccess(res, result);
});

export const access = asyncHandler(async (req: WorkspaceRequest, res: Response) => {
  const board = await boardService.setViewOnly(
    req.workspace!.id,
    boardId(req),
    req.user!.id,
    req.membership!.role,
    req.body.viewOnlyIds
  );
  sendSuccess(res, { board });
});
