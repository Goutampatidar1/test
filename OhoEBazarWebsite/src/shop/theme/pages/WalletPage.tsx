import type { ComponentProps } from "react";
import WalletPanel from "../../WalletPanel";

export default function WalletPage(props: ComponentProps<typeof WalletPanel>) {
  return <section className="wrap page themeWalletPage"><WalletPanel {...props} /></section>;
}
