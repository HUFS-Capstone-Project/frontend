import { QueryClient } from "@tanstack/react-query";

const defaultStaleTime = 60 * 1000;

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: defaultStaleTime,
        retry: retryQuery,
        refetchOnWindowFocus: false,
      },
      mutations: {
        retry: false,
      },
    },
  });
}

export function retryQuery(failureCount: number, error: unknown) {
  const status = getErrorStatus(error);
  return status !== 401 && status !== 403 && status !== 404 && failureCount < 2;
}

export function retryQueryOnce(failureCount: number, error: unknown) {
  return failureCount < 1 && retryQuery(failureCount, error);
}

function getErrorStatus(error: unknown): number | undefined {
  if (!error || typeof error !== "object") return undefined;
  if ("status" in error && typeof error.status === "number") return error.status;
  if ("response" in error) {
    const res = error.response;
    if (res && typeof res === "object" && "status" in res && typeof res.status === "number") {
      return res.status;
    }
  }
  return undefined;
}

export const appQueryClient = createQueryClient();
