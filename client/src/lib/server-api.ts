import { cookies, headers } from "next/headers";
import { auth } from "@/lib/auth";
import { serverEnv } from "@/lib/env";

export async function getServerSession() {
  return auth.api.getSession({
    headers: await headers(),
  });
}

export async function getServerAuthToken(): Promise<string | null> {
  try {
    const reqHeaders = await headers();
    const res = await auth.api.getToken({ headers: reqHeaders });
    return res?.token ?? null;
  } catch {
    return null;
  }
}

export async function serverApiFetch<T>(
  path: string,
  init: RequestInit & { requireJwt?: boolean } = {},
): Promise<T> {
  const forwardHeaders = new Headers(init.headers);
  const cookieStore = await cookies();
  const guestCookie = cookieStore.get("gn_guest_cart");
  if (guestCookie) {
    forwardHeaders.set("cookie", `gn_guest_cart=${guestCookie.value}`);
  }

  if (init.requireJwt !== false) {
    const token = await getServerAuthToken();
    if (token) {
      forwardHeaders.set("authorization", `Bearer ${token}`);
    }
  }

  const res = await fetch(`${serverEnv.API_INTERNAL_URL}/api${path}`, {
    ...init,
    headers: forwardHeaders,
    cache: init.cache ?? "no-store",
  });

  const json = (await res.json()) as {
    success: boolean;
    data?: T;
    error?: { message: string; code?: string };
  };

  if (!res.ok || !json.success) {
    throw new Error(json.error?.message ?? `Request failed (${res.status})`);
  }

  return json.data as T;
}
