import type { ComponentProps } from "react";
import OrderHistory from "../../OrderHistory";

export default function OrdersPage(props: ComponentProps<typeof OrderHistory>) {
  return <section className="wrap page themeOrdersPage"><OrderHistory {...props} /></section>;
}
