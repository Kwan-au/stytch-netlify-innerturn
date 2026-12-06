import * as stytch from "stytch";
import { HttpError } from "./errors.js";

let client;

/**
 * Stytch Node SDK. Only call this from server code (API routes and getServerSideProps).
 * The app store is the source of truth for roles. trusted_metadata is a copy.
 */
export default function loadStytch() {
  if (!process.env.STYTCH_PROJECT_ID || !process.env.STYTCH_SECRET) {
    throw new HttpError(500, "Sign-in is not configured yet.", "config");
  }
  if (!client) {
    client = new stytch.Client({
      project_id: process.env.STYTCH_PROJECT_ID,
      secret: process.env.STYTCH_SECRET,
      env: process.env.STYTCH_PROJECT_ENV === "live" ? stytch.envs.live : stytch.envs.test,
    });
  }
  return client;
}
