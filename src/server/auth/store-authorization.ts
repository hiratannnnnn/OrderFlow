import { AppError } from "@/lib/errors/app-error";

export type StoreMembership = Readonly<{
  role: "manager" | "owner" | "staff";
  storeId: string;
  tenantId: string;
  userId: string;
}>;

export interface StoreMembershipRepository {
  findActiveMembership(
    userId: string,
    storeId: string,
  ): Promise<StoreMembership | null>;
}

export async function requireStoreMembership(options: {
  repository: StoreMembershipRepository;
  storeId: string;
  userId: string | null;
}): Promise<StoreMembership> {
  if (options.userId === null) {
    throw new AppError({
      code: "AUTHENTICATION_REQUIRED",
      message: "ログインが必要です。",
      status: 401,
    });
  }

  const membership = await options.repository.findActiveMembership(
    options.userId,
    options.storeId,
  );
  if (membership === null) {
    throw new AppError({
      code: "STORE_ACCESS_DENIED",
      message: "この店舗を操作する権限がありません。",
      status: 403,
    });
  }

  return membership;
}
