import type { ComponentProps } from "react";
import SignIn from "../../SignIn";

export type LoginPageProps = ComponentProps<typeof SignIn>;

export default function LoginPage(props: LoginPageProps) {
  return <section className="wrap page themeLoginPage" aria-label="Account access"><SignIn {...props} /></section>;
}
