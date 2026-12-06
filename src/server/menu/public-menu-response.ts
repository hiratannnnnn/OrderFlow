import type { PublicMenu } from "@/server/menu/menu-repository";
import { productImagePublicPath } from "@/server/product-images/product-image";

export function toPublicMenuResponse(menu: PublicMenu) {
  return {
    acceptanceRules: menu.acceptanceRules,
    items: menu.items.map((item) => ({
      ...item,
      imagePath:
        item.imagePath === null ? null : productImagePublicPath(item.imagePath),
    })),
    store: {
      name: menu.storeName,
      slug: menu.storeSlug,
    },
  } as const;
}
