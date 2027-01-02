import type { ComponentProps } from "react";
import AccountProfile from "../../AccountProfile";

export default function AccountPage(props: ComponentProps<typeof AccountProfile>) {
  return <section className="wrap page themeAccountPage"><AccountProfile {...props} /></section>;
}
