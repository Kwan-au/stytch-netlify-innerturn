import { authenticateRequest } from "./auth.js";
import { HttpError } from "./errors.js";

export function sendError(res, error) {
  const known = error instanceof HttpError;
  const status = known ? error.status : 500;
  if (!known) console.error(error);
  res.setHeader("Cache-Control", "no-store");
  res.status(status).json({
    error: known ? error.message : "Something went wrong.",
    code: known ? error.code : "error",
  });
}

export function assertMethod(req, methods) {
  if (!methods.includes(req.method)) {
    throw new HttpError(405, "Method not allowed.", "method");
  }
}

export function withAuth(handler, { roles } = {}) {
  return async (req, res) => {
    try {
      res.setHeader("Cache-Control", "no-store");
      const actor = await authenticateRequest(req);
      if (roles && !roles.includes(actor.role)) {
        throw new HttpError(403, "You cannot do that.", "forbidden");
      }
      await handler(req, res, actor);
    } catch (error) {
      sendError(res, error);
    }
  };
}

export function withHandler(handler) {
  return async (req, res) => {
    try {
      res.setHeader("Cache-Control", "no-store");
      await handler(req, res);
    } catch (error) {
      sendError(res, error);
    }
  };
}
