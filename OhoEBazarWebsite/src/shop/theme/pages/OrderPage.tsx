import type { ComponentProps } from "react";
import Tracking from "../../Tracking";
export default function OrderPage(props: ComponentProps<typeof Tracking>) {
  return <section className="wrap page legacySurface"><Tracking {...props} /></section>;
}
