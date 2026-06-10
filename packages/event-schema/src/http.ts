import type { ApiFailure, ApiSuccess } from "./types";

export const ok = <T>(data: T): ApiSuccess<T> => ({ ok: true, data });

export const fail = (code: string, message: string): ApiFailure => ({
  ok: false,
  error: {
    code,
    message,
  },
});
