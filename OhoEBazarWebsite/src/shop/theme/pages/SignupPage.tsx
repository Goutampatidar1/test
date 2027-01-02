import type { LoginPageProps } from "./LoginPage";
import LoginPage from "./LoginPage";

export default function SignupPage(props: LoginPageProps) {
  return <LoginPage {...props} initialMode="signup" />;
}
