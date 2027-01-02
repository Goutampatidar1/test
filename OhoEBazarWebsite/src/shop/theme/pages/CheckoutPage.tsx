import type { ComponentProps } from "react";
import Checkout from "../../Checkout";

export default function CheckoutPage(props: ComponentProps<typeof Checkout>) {
  return <section className="wrap page themeCheckoutPage"><Checkout {...props} /></section>;
}
