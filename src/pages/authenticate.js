import { useEffect, useState } from "react";
import { useRouter } from "next/router";
import { useStytch, useStytchUser } from "@stytch/nextjs";

const SESSION_MINUTES = 480;
let started = false;

export default function AuthenticatePage() {
  const router = useRouter();
  const stytch = useStytch();
  const { user, isInitialized } = useStytchUser();
  const [error, setError] = useState("");

  useEffect(() => {
    if (!router.isReady || !stytch || started) return;
    const token = router.query.token?.toString();
    const type = router.query.stytch_token_type?.toString();
    if (!token) return;
    started = true;
    const done = { session_duration_minutes: SESSION_MINUTES };
    const request = type === "oauth"
      ? stytch.oauth.authenticate(token, done)
      : stytch.magicLinks.authenticate(token, done);
    request.catch(() => {
      started = false;
      setError("That link has expired. Request a new one.");
    });
  }, [router.isReady, router.query, stytch]);

  useEffect(() => {
    if (isInitialized && user) router.replace("/dashboard");
  }, [isInitialized, user, router]);

  return (
    <main className="auth-wait">
      <div className="login-card">
        <h1>Signing you in</h1>
        {error ? <p className="banner">{error}</p> : <p className="fine">Checking the link with Stytch.</p>}
      </div>
    </main>
  );
}
