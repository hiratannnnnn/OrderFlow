import { NextResponse } from "next/server";

type AuthCallbackOptions = Readonly<{
  appOrigin: string;
  exchange(code: string): Promise<void>;
}>;

export function createAuthCallbackGetHandler(
  resolveOptions: () => AuthCallbackOptions,
): (request: Request) => Promise<NextResponse> {
  return async (request) => {
    const url = new URL(request.url);
    const options = resolveOptions();
    const code = url.searchParams.get("code");
    let destination = "/admin/login?error=authentication_failed";

    if (code !== null && code.length <= 2048) {
      try {
        await options.exchange(code);
        destination = safeAdminDestination(url.searchParams.get("next"));
      } catch {
        // Keep one indistinguishable failure redirect and never expose the code.
      }
    }

    const response = NextResponse.redirect(
      new URL(destination, options.appOrigin),
      303,
    );
    response.headers.set("cache-control", "no-store");
    response.headers.set("referrer-policy", "no-referrer");
    return response;
  };
}

function safeAdminDestination(value: string | null): string {
  if (value === null) return "/admin";
  const isAdminPath =
    value === "/admin" ||
    value.startsWith("/admin/") ||
    value.startsWith("/admin?");
  if (!isAdminPath) return "/admin";
  if (value.startsWith("//") || value.includes("\\")) return "/admin";
  try {
    const url = new URL(value, "https://validation.invalid");
    return url.origin === "https://validation.invalid"
      ? url.pathname + url.search
      : "/admin";
  } catch {
    return "/admin";
  }
}
