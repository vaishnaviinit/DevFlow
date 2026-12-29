import { OAuthFinish } from "@/components/oauth/oauth-finish";

// /oauth/google : Google sends you back here.
export default function GoogleCallbackPage() {
  return <OAuthFinish provider="google" />;
}
