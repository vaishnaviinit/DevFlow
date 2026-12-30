import { Response } from "express";
import * as fileService from "./file.service";
import { asyncHandler } from "../../utils/async-handler";
import { BadRequest } from "../../utils/app-error";
import { sendSuccess } from "../../utils/response";
import { AuthRequest } from "../../middleware/auth.middleware";
import { WorkspaceRequest } from "../../middleware/authorize.middleware";

export const upload = asyncHandler(async (req: WorkspaceRequest, res: Response) => {
  const name = req.query.name;
  if (typeof name !== "string" || !Buffer.isBuffer(req.body)) {
    throw BadRequest("Send the file as application/octet-stream with ?name=");
  }
  const attachment = await fileService.saveUpload(req.workspace!.id, req.user!.id, name, req.body);
  sendSuccess(res, { attachment }, 201);
});

export const usage = asyncHandler(async (req: WorkspaceRequest, res: Response) => {
  sendSuccess(res, await fileService.getUsage(req.workspace!.id));
});

export const download = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { fileId } = req.params as Record<string, string>;
  const { file, data } = await fileService.getDownload(fileId, req.user!.id);

  // "attachment" means the browser never runs it as a page
  res.attachment(file.fileName);
  res.type(file.mimeType);
  res.send(data);
});
