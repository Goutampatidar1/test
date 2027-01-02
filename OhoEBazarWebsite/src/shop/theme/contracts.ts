import type { Product, Option, Line, Totals } from "../api";
export type Category = Option & { image?: string };
export type ProductActions = {
  onProduct: (product: Product) => void;
  onAdd: (product: Product, direction?: number) => void;
  onSave: (product: Product) => void;
  isSaved: (product: Product) => boolean;
  quantity: (product: Product) => number;
  disabled?: boolean;
};
export type HeaderProps = {
  categories: Category[]; catalogArea: string; signedIn: boolean;
  quantity: number; savedCount: number; locationLabel?: string;
  onCatalog: (category: string, search: string) => void;
  onProduct: (product: Product) => void; onSaved: () => void;
  onAccount: () => void; onOrders: () => void; onBag: () => void;
  onWallet?: () => void; onLocation?: () => void;
};
export type FooterProps = { categories: Category[]; signedIn: boolean; onAccount: (page: "bag" | "account" | "history" | "wallet") => void };
export type CatalogProps = ProductActions & {
  categories: Category[]; subcategories: Option[]; products: Product[];
  query: string; category: string; subCategory: string; sort: string;
  maxPrice: string; minRating: string; onlySaved: boolean; offersOnly?: boolean; loading: boolean;
  error: string; total?: number; page: number; pages: number;
  seller?: string; onClearSeller?: () => void;
  onFilter: (filter: "query" | "category" | "subCategory" | "sort" | "maxPrice" | "minRating", value: string) => void;
  onPage: (page: number) => void; onRetry: () => void;
};
export type CartProps = {
  lines: Line[]; totals: Totals; signedIn: boolean; busy: boolean; ready: boolean;
  notice?: string; onChange: (line: Line, quantity: number) => void;
  onCheckout: () => void; onReload: () => void;
};
