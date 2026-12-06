import { z } from "zod";
import { AppError } from "@/lib/errors/app-error";
import type {
  PublicMenu,
  PublicMenuRepository,
} from "@/server/menu/menu-repository";

const storeSlugSchema = z
  .string()
  .min(3)
  .max(63)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

export async function getPublicMenu(input: {
  repository: PublicMenuRepository;
  storeSlug: string;
}): Promise<PublicMenu> {
  const result = storeSlugSchema.safeParse(input.storeSlug);
  if (!result.success) {
    throw new AppError({
      code: "STORE_SLUG_INVALID",
      message: "店舗URLが正しくありません。",
      status: 400,
    });
  }
  return input.repository.findByStoreSlug(result.data);
}
