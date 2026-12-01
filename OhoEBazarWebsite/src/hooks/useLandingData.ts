import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import type {
  AppConfig,
  PublicCategory,
  PublicHotDeal,
  PublicProduct,
  PublicVendor,
} from "@/lib/types";

export type LandingData = {
  status: "loading" | "ready";
  /** `live` = backend answered; `fixtures` = dev-only offline data; `offline` = no data at all. */
  source: "live" | "fixtures" | "offline";
  config: AppConfig | null;
  ecomCategories: PublicCategory[];
  products: PublicProduct[];
  vendors: PublicVendor[];
  hotDeals: PublicHotDeal[];
};

const EMPTY: LandingData = {
  status: "loading",
  source: "offline",
  config: null,
  ecomCategories: [],
  products: [],
  vendors: [],
  hotDeals: [],
};

export function useLandingData(): LandingData {
  const [data, setData] = useState<LandingData>(EMPTY);

  useEffect(() => {
    const controller = new AbortController();
    const s = controller.signal;

    (async () => {
      const [config, ecom, products, vendors, hotDeals] = await Promise.all([
        api.appConfig(s),
        api.ecomCategories(s),
        api.products(s),
        api.vendors(s),
        api.hotDeals(s),
      ]);
      if (s.aborted) return;

      const reachable = [config, ecom, products].some(Boolean);

      if (!reachable && import.meta.env.DEV) {
        const f = await import("@/data/devFixtures");
        if (s.aborted) return;
        setData({
          ...EMPTY,
          status: "ready",
          source: "fixtures",
          ecomCategories: f.devEcomCategories,
          products: f.devProducts,
          vendors: f.devVendors,
        });
        return;
      }

      setData({
        status: "ready",
        source: reachable ? "live" : "offline",
        config: config?.data?.[0] ?? null,
        ecomCategories: ecom?.data ?? [],
        products: products?.data ?? [],
        vendors: vendors?.data ?? [],
        hotDeals: hotDeals?.status && hotDeals.enabled !== false ? hotDeals.data : [],
      });
    })();

    return () => controller.abort();
  }, []);

  return data;
}
